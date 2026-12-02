// parse.ts

import type { Token } from "./tokens.js";
import {
	ProgramNode, StatementNode, VariableDeclarationNode, ExpressionNode, NumberLiteralNode,
	StringLiteralNode, IdentifierNode, FunctionDeclarationNode, DeclarationNode, EventHandlerNode,
	ReturnStatementNode, ExpressionStatementNode, CallExpressionNode, EventCallExpressionNode,
	FunctionLiteralNode, ParameterNode
} from "./ast.js";

export function parse(tokens: Token[]): ProgramNode {

	let i = 0;

	function current(): Token {
		return tokens[i];
	}

	function advance(): Token {
		i++;
		return tokens[i];
	}

	function expect<T extends Token["type"]>(
		type: T
	): Extract<Token, { type: T }> {

		const token = current();

		if (token.type !== type) {
			throw new Error(
				`Expected ${type} got ${token.type} at line ${token.line}, column ${token.column}`
			);
		}

		advance();

		return token as Extract<Token, { type: T }>;
	}

	function expectEither<T extends Token["type"]>(
		...types: T[]
	): Extract<Token, { type: T }> {
		const token = current();

		if (types.includes(token.type as T)) {
			advance();
			return token as Extract<Token, { type: T }>;
		}

		throw new Error(
			`Expected one of ${types.join(", ")} got ${token.type} at line ${token.line}, column ${token.column}`
		);
	}

	const declarations: DeclarationNode[] = [];

	const options: {
		name: string;
		value: string;
	}[] = [];

	while (current().type === "OPTION") {

		const key = expect("OPTION");
		const value = expect("IDENT");

		options.push({
			name: key.value,
			value: value.value
		});
	}

	// Main loop, top level statements only (Events, Vars, and Functions)
	while (current().type !== "EOF") {

		let mods: string[] = [];

		if (current().type === "EVENT") {
			declarations.push(parseEvent());
			continue;
		}

		if (current().type === "MODIFIER") {
			mods = parseModifiers();
		}

		if (current().type === "FUNCTION") {
			declarations.push(parseFunction(mods));
			continue;
		}

		if (current().type === "VAR") {
			declarations.push(parseVariable(mods));
			continue;
		}

		advance();
	}

	return {
		type: "Program",
		options,
		declarations
	};

	function parseModifiers(): string[] {
		const modifiers: string[] = [];

		while (current().type === "MODIFIER") {
			const modifier =
				current() as Extract<Token, { type: "MODIFIER" }>;

			modifiers.push(modifier.value);

			advance();
		}

		return modifiers;
	}

	function parseStatement(): StatementNode {

		if (current().type === "VAR") {
			return parseVariable();
		}

		if (current().type === "FUNCTION") {
			return parseFunction();
		}

		if (current().type === "RETURN") {
			return parseReturn();
		}

		if (
			current().type === "IDENT" ||
			current().type === "STRING" ||
			current().type === "NUMBER" ||
			current().type === "LPAREN" ||
			current().type === "FUNCTION" ||
			current().type === "MODIFIER"
		) {
			return parseExpressionStatement();
		}

		throw new Error(
			`Unexpected token ${current().type} at line ${current().line}, column ${current().column}`
		);
	}

	function parseExpressionStatement(): ExpressionStatementNode {

		const expression = parseExpression();

		expect("SEMICOLON");

		return {
			type: "ExpressionStatement",
			expression
		};
	}

	function parseEvent(): EventHandlerNode {

		const event = expect("EVENT");

		const params: ParameterNode[] = [];
		const filters: string[] = [];

		let useParams: boolean = false; // If we don't use params, then we could use filters.

		if (current().type === "LPAREN") {
			useParams = true;
			advance();

			while (
				current().type !== "RPAREN" &&
				current().type !== "EOF"
			) {
				params.push(parseParameter(false));

				if (current().type === "COMMA") {
					advance();
				}
			}

			expect("RPAREN");
		}

		while (current().type === "IDENT") {
			if (useParams) throw new Error("Can't use both filters and params!");
			filters.push((current() as Extract<Token, { type: "IDENT" }>).value);
			advance();
			if (current().type === "COMMA") { advance(); continue; }
		}

		expect("LBRACE");

		const body: StatementNode[] = [];

		while (
			current().type !== "RBRACE" &&
			current().type !== "EOF"
		) {
			body.push(parseStatement());
		}

		expect("RBRACE");

		// Lastly check if event is valid.

		const events = [
			{
				name: "Start",
				canUseParams: false,
				canUseFilters: false
			},

			{
				name: "Keyup",
				canUseParams: true,
				canUseFilters: true
			},
			{
				name: "Keydown",
				canUseParams: true,
				canUseFilters: true
			},
			{
				name: "receive",
				canUseParams: false,
				canUseFilters: true
			},
			{
				name: "MouseDown",
				canUseParams: true,
				canUseFilters: false
			},
			{
				name: "MouseUp",
				canUseParams: true,
				canUseFilters: false
			},
			{
				name: "Click",
				canUseParams: false,
				canUseFilters: false
			},
			{
				name: "MouseOver",
				canUseParams: true,
				canUseFilters: true
			},
			{
				name: "MouseOut",
				canUseParams: true,
				canUseFilters: true
			},
			{
				name: "WhenSoundPlay",
				canUseParams: false,
				canUseFilters: true
			},
			{
				name: "WhenSoundStop",
				canUseParams: false,
				canUseFilters: true
			},
			{
				name: "WhenNetRequestSent",
				canUseParams: false,
				canUseFilters: false
			},
			{
				name: "WhenNetRequestRespond",
				canUseParams: false,
				canUseFilters: false
			},
			{
				name: "refresh",
				canUseParams: false,
				canUseFilters: false
			}
		];

		// Check if events are correct. The type checker will check the rest later.
		const eventInfo =
			events.find(e => e.name === event.value);

		if (!eventInfo) {
			throw new Error(
				"Not a valid event! For custom events, use '@receive MessageName {}'"
			);
		}

		if (!eventInfo.canUseFilters && filters.length > 0) {
			throw new Error("Event does not support filters!");
		}

		if (!eventInfo.canUseParams && params.length > 0) {
			throw new Error("Event does not support params!");
		}

		return {
			type: "EventHandler",
			name: event.value,
			params,
			filters,
			body
		};
	}

	function parseFunction(modifiers: string[] = []): FunctionDeclarationNode {
		expect("FUNCTION");
		const name = expect("IDENT").value;

		const params: ParameterNode[] = [];

		// Params
		expect("LPAREN");

		while (
			current().type !== "RPAREN" &&
			current().type !== "EOF"
		) {
			params.push(parseParameter());

			if (current().type === "COMMA") {
				advance();
			}
		}

		expect("RPAREN");

		let returnType = "*";

		if (current().type === "COLON") {
			advance();

			if (current().type === "MUL") {
				advance();
				returnType = "*";
			} else {
				returnType = expect("IDENT").value;
			}
		}

		expect("LBRACE");

		// Body
		const body: StatementNode[] = [];
		while (
			current().type !== "RBRACE" &&
			current().type !== "EOF"
		) {
			body.push(parseStatement());
		}

		expect("RBRACE");

		return {
			type: "FunctionDeclaration",
			name,
			body,
			params,
			modifiers: modifiers,
			returnType
		};
	}

	function parseFunctionLiteral(modifiers: string[] = []): FunctionLiteralNode {
		expect("FUNCTION");

		const params: ParameterNode[] = [];

		expect("LPAREN");

		while (
			current().type !== "RPAREN" &&
			current().type !== "EOF"
		) {
			params.push(parseParameter());

			if (current().type === "COMMA") {
				advance();
			}
		}

		expect("RPAREN");

		let returnType = "*";

		if (current().type === "COLON") {
			advance();

			if (current().type === "MUL") {
				advance();
				returnType = "*";
			} else {
				returnType = expect("IDENT").value;
			}
		}

		expect("LBRACE");

		const body: StatementNode[] = [];

		while (
			current().type !== "RBRACE" &&
			current().type !== "EOF"
		) {
			body.push(parseStatement());
		}

		expect("RBRACE");

		return {
			type: "FunctionLiteral",
			params,
			returnType,
			body,
			modifiers
		};
	}

	function parseParameter(canAssign: boolean = true): ParameterNode {
		const name = expect("IDENT").value;

		let paramType = "*";
		let defaultValue: ExpressionNode | undefined;

		if (current().type === "COLON") {
			advance();

			if (current().type === "MUL") {
				advance();
				paramType = "*";
			} else {
				paramType = expect("IDENT").value;
			}
		}

		if (current().type === "ASSIGN") {
			if (!canAssign) throw new Error("Parameter cannot be assigned");
			advance();
			defaultValue = parseExpression();
		}

		return {
			name,
			paramType,
			defaultValue
		};
	}

	function parseVariable(modifiers: string[] = []): VariableDeclarationNode {

		expect("VAR");

		const name = expect("IDENT");

		let next = expectEither(
			"ASSIGN",
			"SEMICOLON",
			"COLON"
		);

		// Default to null
		let value: ExpressionNode = {
			type: "empty",
			value: null
		};

		let varType: string = "*";

		if (next.type === "COLON") {
			varType = expect("IDENT").value;

			next = expectEither("ASSIGN", "SEMICOLON");
		}

		if (next.type === "ASSIGN") {
			value = parseExpression();
			expect("SEMICOLON");
		}

		return {
			type: "VariableDeclaration",
			name: name.value,
			value,
			modifiers,
			varType
		};
	}

	function parseExpression(): ExpressionNode {
		return parseAssignment();
	}

	function parseAssignment(): ExpressionNode {

		const left = parseAddition();

		if (current().type === "ASSIGN") {

			if (left.type !== "Identifier") {
				throw new Error(
					`Invalid assignment target at line ${current().line}, column ${current().column}`
				);
			}

			advance();

			const value = parseAssignment();

			return {
				type: "AssignmentExpression",
				target: left,
				value
			};
		}

		return left;
	}

	function parseAddition(): ExpressionNode {

		let left = parseMultiplication();

		while (
			current().type === "ADD" ||
			current().type === "SUB"
		) {

			const operatorToken =
				current() as Extract<
					Token,
					{ type: "ADD" } | { type: "SUB" }
				>;

			const operator = operatorToken.value;

			advance();

			const right = parseMultiplication();

			left = {
				type: "BinaryExpression",
				operator,
				left,
				right
			};
		}

		return left;
	}

	function parseMultiplication(): ExpressionNode {

		let left = parsePrimary();

		while (
			current().type === "MUL" ||
			current().type === "DIV"
		) {

			const operatorToken =
				current() as Extract<
					Token,
					{ type: "MUL" } | { type: "DIV" }
				>;

			const operator = operatorToken.value;

			advance();

			const right = parsePrimary();

			left = {
				type: "BinaryExpression",
				operator,
				left,
				right
			};
		}

		return left;
	}

	function parsePrimary(): ExpressionNode {

		const token = current();

		switch (token.type) {

			case "NUMBER":
				advance();

				return {
					type: "NumberLiteral",
					value: token.value
				};

			case "STRING":
				advance();

				return {
					type: "StringLiteral",
					value: token.value
				};

			case "LPAREN":
				expect("LPAREN");

				const expression =
					parseExpression();

				expect("RPAREN");

				return expression;

			case "IDENT": {

				advance();

				if (
					token.type === "IDENT" &&
					token.value === "call"
				) {

					const event =
						expect("EVENT");

					return {
						type: "EventCallExpression",
						name: event.value
					};
				}

				if (current().type === "LPAREN") {

					expect("LPAREN");

					const args: ExpressionNode[] = [];

					while (
						current().type !== "RPAREN" &&
						current().type !== "EOF"
					) {

						args.push(
							parseExpression()
						);

						if (current().type === "COMMA") {
							advance();
						}
					}

					expect("RPAREN");

					return {
						type: "CallExpression",
						name: token.value,
						args
					};
				}

				return {
					type: "Identifier",
					name: token.value
				};
			}

			case "empty":
				advance();
				return {
					type: "empty",
					value: null
				};

			case "FUNCTION":
				return parseFunctionLiteral();

			case "MODIFIER": {

				const modifiers = parseModifiers();

				if (current().type === "FUNCTION") {

					const func = parseFunctionLiteral(modifiers);

					return func;
				}

				throw new Error(
					`Unexpected modifier, only "strict" supported here. ${modifiers.join(", ")}`
				);
			}

			default:
				throw new Error(
					`Unexpected token ${token.type} at line ${token.line}, column ${token.column}`
				);
		}
	}

	function parseReturn(): ReturnStatementNode {

		expect("RETURN");

		const value = parseExpression();

		expect("SEMICOLON");

		return {
			type: "ReturnStatement",
			value
		};
	}
}