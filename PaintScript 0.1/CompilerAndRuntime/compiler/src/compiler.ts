import { lex } from "./lexer";
import {
	DeclarationNode,
	EventHandlerNode,
	ExpressionNode,
	FunctionDeclarationNode,
	ProgramNode,
	StatementNode,
	VariableDeclarationNode
} from "./ast";
import { parse } from "./parser";
import { analyzeScript } from "./analyze";

type Instruction = {
	op: string;
	fields: Record<string, unknown>;
};

type EventFilterInstruction = {
	op: "comparator";
	args: string[];
};

type EventInstruction = Instruction | EventFilterInstruction;

function literal(type: string, value: unknown) {
	return { kind: "literal", type, value };
}

function staticValue(expression: ExpressionNode): unknown {
	switch (expression.type) {
		case "NumberLiteral":
		case "StringLiteral":
		case "BooleanLiteral":
			return expression.value;
		case "empty":
			return null;
		case "ObjectLiteral": {
			const value: Record<string, unknown> = {};
			for (const property of expression.properties) {
				value[property.name] = staticValue(property.value);
			}
			return value;
		}
		default:
			return null;
	}
}

function memberName(instanceName: string, method: string) {
	return {
		kind: "member",
		args: [literal("String", instanceName), literal("String", method)]
	};
}

function expressionToIR(expression: ExpressionNode, instanceName: string): unknown {
	switch (expression.type) {
		case "NumberLiteral":
			return literal("Number", expression.value);
		case "StringLiteral":
			return literal("String", expression.value);
		case "BooleanLiteral":
			return literal("Boolean", expression.value);
		case "empty":
			return literal("*", null);
		case "Identifier":
			return expression.name === "this"
				? { kind: "this" }
				: { kind: "var", name: expression.name };
		case "BinaryExpression":
			return {
				kind: "binary",
				op: expression.operator,
				left: expressionToIR(expression.left, instanceName),
				right: expressionToIR(expression.right, instanceName)
			};
		case "UnaryExpression":
			return {
				kind: "unary",
				op: expression.operator,
				expr: expressionToIR(expression.expression, instanceName),
				prefix: expression.prefix
			};
		case "TypeTestExpression":
			return {
				kind: "expression",
				op: "is",
				args: [
					expressionToIR(expression.expression, instanceName),
					{ kind: "type", value: expression.typeName }
				]
			};
		case "AssignmentExpression":
			return {
				kind: "assignment",
				op: expression.operator,
				target: expressionToIR(expression.target, instanceName),
				value: expressionToIR(expression.value, instanceName)
			};
		case "EventCallExpression":
			return {
				kind: "event_call",
				name: expression.name,
				args: expression.args.map(argument => expressionToIR(argument, instanceName))
			};
		case "CallExpression":
			return {
				kind: "call",
				name: expression.name,
				args: expression.args.map(argument => expressionToIR(argument, instanceName))
			};
		case "MemberExpression":
			return {
				kind: "property",
				target: expressionToIR(expression.target, instanceName),
				name: expression.name
			};
		case "IndexExpression":
			return {
				kind: "index",
				target: expressionToIR(expression.target, instanceName),
				index: expressionToIR(expression.index, instanceName)
			};
		case "MemberCallExpression":
			return {
				kind: "member",
				target: expression.target.type === "Identifier" && expression.target.name === "this"
					? instanceName
					: expressionToIR(expression.target, instanceName),
				method: expression.name,
				args: expression.args.map(argument => expressionToIR(argument, instanceName))
			};
		case "ObjectLiteral": {
			const properties: Record<string, unknown> = {};
			for (const property of expression.properties) {
				properties[property.name] = expressionToIR(property.value, instanceName);
			}
			return { kind: "object", properties };
		}
		case "FunctionLiteral":
			return {
				kind: "function",
				parameters: expression.params.map(parameter => ({
					name: parameter.name,
					type: parameter.paramType
				})),
				returnType: expression.returnType,
				code: expression.body.map(statement =>
					statementToIR(statement, instanceName, new Set())
				)
			};
	}
}

function toCallInstruction(
	name: string | Record<string, unknown>,
	args: ExpressionNode[],
	instanceName: string
): Instruction {
	return {
		op: "call",
		fields: {
			name,
			args: args.map(argument => expressionToIR(argument, instanceName))
		}
	};
}

function variableMetadata(variable: VariableDeclarationNode) {
	return {
		name: variable.name,
		type: variable.varType,
		value: {
			type: variable.varType,
			value: staticValue(variable.value)
		},
		isPublic: variable.modifiers.includes("public"),
		isPrivate: variable.modifiers.includes("private"),
		isConst: variable.modifiers.includes("const")
	};
}

function assignmentTarget(expression: ExpressionNode, instanceName: string): unknown {
	if (expression.type === "Identifier") return expression.name;

	if (expression.type === "MemberExpression") {
		const target = expression.target.type === "Identifier" && expression.target.name === "this"
			? instanceName
			: expression.target.type === "Identifier"
				? expression.target.name
				: null;

		if (target !== null) return { target, method: expression.name };
	}

	return expressionToIR(expression, instanceName);
}

function typeBinding(statement: StatementNode, instanceName: string): Instruction[] {
	if (
		statement.type !== "IfStatement" ||
		statement.condition.type !== "TypeTestExpression" ||
		!statement.condition.bindingName
	) {
		return [];
	}

	return [{
		op: "var",
		fields: {
			name: statement.condition.bindingName,
			type: statement.condition.typeName,
			value: {
				kind: "cast",
				type: statement.condition.typeName,
				value: expressionToIR(statement.condition.expression, instanceName)
			}
		}
	}];
}

function statementToIR(
	statement: StatementNode,
	instanceName: string,
	functionNames: Set<string>
): Instruction {
	switch (statement.type) {
		case "VariableDeclaration":
			return {
				op: "var",
				fields: {
					name: statement.name,
					type: statement.varType,
					value: expressionToIR(statement.value, instanceName),
					isConst: statement.modifiers.includes("const")
				}
			};
		case "FunctionDeclaration":
			return {
				op: "function",
				fields: functionMetadata(statement, instanceName, functionNames)
			};
		case "IfStatement":
			{
				let otherwise = (statement.else ?? []).map(child =>
					statementToIR(child, instanceName, functionNames)
				);
				for (let i = statement.elseIf.length - 1; i >= 0; i--) {
					const branch = statement.elseIf[i];
					otherwise = [{
						op: "if",
						fields: {
							condition: expressionToIR(branch.condition, instanceName),
							then: branch.body.map(child =>
								statementToIR(child, instanceName, functionNames)
							),
							else: otherwise
						}
					}];
				}

				return {
					op: "if",
					fields: {
						condition: expressionToIR(statement.condition, instanceName),
						then: [
							...typeBinding(statement, instanceName),
							...statement.then.map(child => statementToIR(child, instanceName, functionNames))
						],
						else: otherwise
					}
				};
			}
		case "RepeatStatement":
			return {
				op: "repeat",
				fields: {
					mode: statement.mode,
					condition: statement.mode === "times"
						? statement.value
							? expressionToIR(statement.value, instanceName)
							: null
						: statement.condition
							? expressionToIR(statement.condition, instanceName)
							: null,
					body: statement.body.map(child => statementToIR(child, instanceName, functionNames))
				}
			};
		case "ForStatement":
			return {
				op: "for",
				fields: {
					initialization: statement.initialization === null
						? null
						: statement.initialization.type === "VariableDeclaration"
							? statementToIR(statement.initialization, instanceName, functionNames)
							: expressionToIR(statement.initialization, instanceName),
					condition: statement.condition
						? expressionToIR(statement.condition, instanceName)
						: null,
					update: statement.update
						? expressionToIR(statement.update, instanceName)
						: null,
					body: statement.body.map(child => statementToIR(child, instanceName, functionNames))
				}
			};
		case "WaitStatement":
			return statement.mode === "until"
				? {
					op: "wait_until",
					fields: { condition: expressionToIR(statement.condition!, instanceName) }
				}
				: {
					op: "wait",
					fields: {
						duration: statement.duration
							? expressionToIR(statement.duration, instanceName)
							: null,
						unit: statement.unit
							? expressionToIR(statement.unit, instanceName)
							: null
					}
				};
		case "BroadcastStatement":
			return {
				op: statement.wait ? "broadcastAndWait" : "broadcast",
				fields: { message: statement.message }
			};
		case "ReturnStatement":
			return {
				op: "return",
				fields: {
					value: statement.value
						? expressionToIR(statement.value, instanceName)
						: null
				}
			};
		case "ExpressionStatement": {
			const expression = statement.expression;
			if (expression.type === "EventCallExpression") {
				return {
					op: "event_call",
					fields: {
						name: expression.name,
						args: expression.args.map(argument => expressionToIR(argument, instanceName))
					}
				};
			}
			if (expression.type === "AssignmentExpression") {
				const right = expressionToIR(expression.value, instanceName);
				return {
					op: "assign",
					fields: {
						name: assignmentTarget(expression.target, instanceName),
						value: expression.operator === "="
							? right
							: {
								kind: "binary",
								op: expression.operator.slice(0, -1),
								left: expressionToIR(expression.target, instanceName),
								right
							}
					}
				};
			}
			if (expression.type === "CallExpression") {
				if (
					functionNames.has(expression.name) ||
					["wait", "negative", "positive", "MessageExists"].includes(expression.name)
				) {
					return toCallInstruction(expression.name, expression.args, instanceName);
				}
				return toCallInstruction(
					memberName(instanceName, expression.name),
					expression.args,
					instanceName
				);
			}
			if (expression.type === "MemberCallExpression") {
				const name = expression.target.type === "Identifier" && expression.target.name === "this"
					? memberName(instanceName, expression.name)
					: {
						kind: "member",
						target: expressionToIR(expression.target, instanceName),
						method: expression.name
					};
				return toCallInstruction(name, expression.args, instanceName);
			}
			return {
				op: "expression",
				fields: { value: expressionToIR(expression, instanceName) }
			};
		}
	}
}

function functionMetadata(
	func: FunctionDeclarationNode,
	instanceName: string,
	functionNames: Set<string>
) {
	return {
		name: func.name,
		strict: func.modifiers.includes("strict"),
		parameters: func.params.map(parameter => ({
			name: parameter.name,
			type: parameter.paramType,
			defaultValue: parameter.defaultValue
				? expressionToIR(parameter.defaultValue, instanceName)
				: null
		})),
		returnType: func.returnType,
		code: func.body.map(statement => statementToIR(statement, instanceName, functionNames)),
		isPublic: func.modifiers.includes("public"),
		isPrivate: func.modifiers.includes("private")
	};
}

function eventName(event: EventHandlerNode): string {
	return event.name;
}

function compileProgram(program: ProgramNode, spriteName: string, instanceName: string) {
	const declarations: DeclarationNode[] = program.declarations;
	const functions = declarations.filter(
		(declaration): declaration is FunctionDeclarationNode =>
			declaration.type === "FunctionDeclaration"
	);
	const functionNames = new Set(functions.map(func => func.name));
	const globalVariables: Record<string, ReturnType<typeof variableMetadata>> = {};
	const globalFunctions: Record<string, ReturnType<typeof functionMetadata>> = {};
	const variables: Record<string, ReturnType<typeof variableMetadata>> = {};
	const compiledFunctions: Record<string, ReturnType<typeof functionMetadata>> = {};
	const events: Record<string, EventInstruction[][]> = {};

	for (const declaration of declarations) {
		if (declaration.type === "VariableDeclaration") {
			const output = variableMetadata(declaration);
			if (declaration.modifiers.includes("global")) {
				globalVariables[declaration.name] = output;
			} else {
				variables[declaration.name] = output;
			}
		} else if (declaration.type === "FunctionDeclaration") {
			const output = functionMetadata(declaration, instanceName, functionNames);
			if (declaration.modifiers.includes("global")) {
				globalFunctions[declaration.name] = output;
			} else {
				compiledFunctions[declaration.name] = output;
			}
		} else {
			const key = eventName(declaration);
			events[key] ??= [];
			const filters = declaration.filters.map(filter => {
				if (filter.type === "Identifier") return filter.name;
				if (filter.type === "StringLiteral") return filter.value;
				if (filter.type === "MemberExpression") return filter.name;
				throw new Error(`Unsupported event filter for '${key}'.`);
			});
			events[key].push([
				...(filters.length > 0 ? [{ op: "comparator" as const, args: filters }] : []),
				...declaration.body.map(statement =>
					statementToIR(statement, instanceName, functionNames)
				)
			]);
		}
	}

	return {
		version: program.options.find(option => option.name === "PaintScript")?.value ?? "0.1",
		globals: { variables: globalVariables, functions: globalFunctions },
		name: spriteName,
		instance: instanceName,
		variables,
		functions: compiledFunctions,
		events
	};
}

export function compilePaintScript(
	spriteName: string,
	instanceName: string,
	source: string,
	filename: string
): string {
	try {
		const program = parse(lex(source));
		const declaredInstance = program.options.find(option => option.name === "Sprite")?.value.trim();
		if (!declaredInstance) throw new Error("Missing #Sprite metadata.");
		if (declaredInstance !== instanceName) {
			throw new Error(
				`Instance name '${instanceName}' does not match sprite metadata '${declaredInstance}'.`
			);
		}
		if (!program.options.some(option => option.name === "PaintScript")) {
			throw new Error("Missing #PaintScript metadata.");
		}

		return JSON.stringify(compileProgram(program, spriteName, instanceName));
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return `!Error! Failed to compile PaintScript source (${filename}): ${message}`;
	}
}

export function analyzeFile(spriteName: string,
	instanceName: string,
	source: string,
	filename: string):string {
		return analyzeScript(spriteName, instanceName, source, filename);
	}