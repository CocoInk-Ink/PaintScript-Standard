import type { Token } from "./tokens.js";
import { ParseError } from "./parseError.js";
import {
	AssignmentExpressionNode,
	BroadcastStatementNode,
	DeclarationNode,
	EventHandlerNode,
	ExpressionNode,
	ForStatementNode,
	FunctionDeclarationNode,
	FunctionLiteralNode,
	IfStatementNode,
	ParameterNode,
	ProgramNode,
	RepeatStatementNode,
	ReturnStatementNode,
	StatementNode,
	VariableDeclarationNode,
	WaitStatementNode
} from "./ast.js";

export function parse(tokens: Token[]): ProgramNode {
	let i = 0;

	function current(): Token {
		return tokens[i] ?? tokens[tokens.length - 1];
	}

	function advance(): Token {
		const token = current();
		if (token.type !== "EOF") i++;
		return token;
	}

	function expect<T extends Token["type"]>(type: T): Extract<Token, { type: T }> {
		const token = current();
		if (token.type !== type) {
			throw new ParseError(
				`Expected ${type}, got ${token.type} at line ${token.line}, column ${token.column}`,
				token.line,
				token.column,
				tokenLength(token)
			);
		}
		advance();
		return token as Extract<Token, { type: T }>;
	}

	function matchType(...types: Token["type"][]): Token | undefined {
		if (!types.includes(current().type)) return undefined;
		return advance();
	}

	function matchValue(...values: string[]): Token | undefined {
		const token = current();
		if (!("value" in token) || typeof token.value !== "string" || !values.includes(token.value)) return undefined;
		return advance();
	}

	function isValue(value: string): boolean {
		const token = current();
		return "value" in token && token.value === value;
	}

	function fail(message: string): never {
		const token = current();
		throw new ParseError(
			`${message} at line ${token.line}, column ${token.column}`,
			token.line,
			token.column,
			tokenLength(token)
		);
	}

	function tokenLength(token: Token): number {
		return "value" in token && typeof token.value === "string"
			? Math.max(token.value.length, 1)
			: 1;
	}

	const options: ProgramNode["options"] = [];
	while (current().type === "OPTION") {
		const key = expect("OPTION");
		const value = expect("IDENT");
		options.push({ name: key.value, value: value.value.trim() });
	}

	const declarations: DeclarationNode[] = [];
	while (current().type !== "EOF") {
		if (current().type === "EVENT") {
			declarations.push(parseEvent());
			continue;
		}

		const modifiers = parseModifiers();
		if (current().type === "FUNCTION") {
			declarations.push(parseFunction(modifiers));
		} else if (current().type === "VAR" || current().type === "CONST") {
			declarations.push(parseVariable(modifiers));
		} else {
			fail("Expected an event, function, or variable declaration");
		}
	}

	return {
		type: "Program",
		options,
		declarations
	};

	function parseModifiers(): string[] {
		const modifiers: string[] = [];
		while (current().type === "MODIFIER") {
			const modifier = advance();
			if ("value" in modifier && typeof modifier.value === "string") {
				modifiers.push(modifier.value);
			}
		}
		return modifiers;
	}

	function parseEvent(): EventHandlerNode {
		const event = expect("EVENT");
		const name = canonicalEventName(event.value);
		if (!name) fail(`Not a valid event '${event.value}'`);

		const params: ParameterNode[] = [];
		const filters: ExpressionNode[] = [];

		if (matchType("LPAREN")) {
			const hasTypedParams =
				current().type === "IDENT" &&
				tokens[i + 1]?.type === "COLON";

			if (hasTypedParams) {
				while (current().type !== "RPAREN" && current().type !== "EOF") {
					params.push(parseParameter(false));
					if (!matchType("COMMA")) break;
				}
			} else {
				while (current().type !== "RPAREN" && current().type !== "EOF") {
					filters.push(parseExpression());
					if (!matchType("COMMA")) break;
				}
			}
			expect("RPAREN");
		} else {
			while (current().type === "IDENT") {
				filters.push(parsePostfix());
				if (!matchType("COMMA")) break;
			}
		}

		if (params.length > 0 && filters.length > 0) {
			fail("An event cannot have both parameters and filters");
		}
		if (params.length > 0 && !eventAllowsParams(name)) {
			fail(`Event '${name}' does not support parameters`);
		}
		if (filters.length > 0 && !eventAllowsFilters(name)) {
			fail(`Event '${name}' does not support filters`);
		}

		const body = parseBlock();
		return {
			type: "EventHandler",
			name,
			params,
			filters,
			body
		};
	}

	function canonicalEventName(name: string): string | undefined {
		const names: Record<string, string> = {
			start: "Start",
			receive: "receive",
			onclick: "OnClick",
			click: "OnClick",
			keydown: "KeyDown",
			keyup: "KeyUp",
			mousedown: "MouseDown",
			mouseup: "MouseUp",
			mouseover: "MouseOver",
			mouseout: "MouseOut",
			whensoundplay: "WhenSoundPlay",
			whensoundstop: "WhenSoundStop",
			whennetrequestsent: "WhenNetRequestSent",
			whennetrequestrespond: "WhenNetRequestRespond",
			refresh: "Refresh"
		};
		return names[name.toLowerCase()];
	}

	function eventAllowsParams(name: string): boolean {
		return ["KeyDown", "KeyUp", "MouseDown", "MouseUp", "MouseOver", "MouseOut"].includes(name);
	}

	function eventAllowsFilters(name: string): boolean {
		return ["receive", "KeyDown", "KeyUp", "MouseOver", "MouseOut", "WhenSoundPlay", "WhenSoundStop"].includes(name);
	}

	function parseFunction(modifiers: string[] = []): FunctionDeclarationNode {
		expect("FUNCTION");
		const name = expect("IDENT").value;
		const params = parseParameters();
		const returnType = parseOptionalReturnType();
		const body = parseBlock();
		matchType("SEMICOLON");

		return {
			type: "FunctionDeclaration",
			name,
			returnType,
			modifiers,
			params,
			body
		};
	}

	function parseFunctionLiteral(modifiers: string[] = []): FunctionLiteralNode {
		expect("FUNCTION");
		const params = parseParameters();
		const returnType = parseOptionalReturnType();
		const body = parseBlock();
		return { type: "FunctionLiteral", returnType, modifiers, params, body };
	}

	function parseParameters(): ParameterNode[] {
		expect("LPAREN");
		const params: ParameterNode[] = [];
		while (current().type !== "RPAREN" && current().type !== "EOF") {
			params.push(parseParameter());
			if (!matchType("COMMA")) break;
		}
		expect("RPAREN");
		return params;
	}

	function parseParameter(canAssign = true): ParameterNode {
		const name = expect("IDENT").value;
		let paramType = "*";
		let defaultValue: ExpressionNode | undefined;

		if (matchType("COLON")) paramType = parseType();
		if (consumeOperator("=")) {
			if (!canAssign) fail("Event parameters cannot have default values");
			defaultValue = parseExpression();
		}

		return { name, paramType, defaultValue };
	}

	function parseOptionalReturnType(): string {
		if (!matchType("COLON")) return "*";
		return parseType();
	}

	function parseType(): string {
		if (consumeOperator("*")) return "*";
		return expect("IDENT").value;
	}

	function parseVariable(modifiers: string[] = [], requireTerminator = true): VariableDeclarationNode {
		const declaration = advance();
		if (declaration.type === "CONST") modifiers = [...modifiers, "const"];

		const name = expect("IDENT").value;
		let varType = "*";
		if (matchType("COLON")) varType = parseType();

		let value: ExpressionNode = { type: "empty", value: null };
		if (consumeOperator("=")) value = parseExpression();
		else if (declaration.type === "CONST") fail("A const declaration requires an initial value");

		if (requireTerminator) consumeTerminator();
		return { type: "VariableDeclaration", name, varType, value, modifiers };
	}

	function parseBlock(): StatementNode[] {
		expect("LBRACE");
		const body: StatementNode[] = [];
		while (current().type !== "RBRACE" && current().type !== "EOF") {
			const statement = parseStatement();
			body.push(statement);
			if (
				statement.type === "RepeatStatement" &&
				statement.mode === "forever" &&
				current().type !== "RBRACE"
			) {
				fail("'forever' must be the final instruction in its scope");
			}
		}
		expect("RBRACE");
		return body;
	}

	function parseBody(): StatementNode[] {
		if (matchValue("then")) {
			return current().type === "LBRACE" ? parseBlock() : [parseStatement()];
		}
		return current().type === "LBRACE" ? parseBlock() : [parseStatement()];
	}

	function parseStatement(): StatementNode {
		const token = current();
		if (token.type === "VAR" || token.type === "CONST") return parseVariable();
		if (token.type === "FUNCTION") return parseFunction();
		if (token.type === "MODIFIER") {
			const modifiers = parseModifiers();
			if (current().type === "FUNCTION") return parseFunction(modifiers);
			fail("Modifiers can only be used on declarations");
		}
		if (token.type === "RETURN") return parseReturn();
		if (token.type === "IDENT") {
			if (isValue("if")) return parseIf();
			if (isValue("repeat")) return parseRepeat();
			if (isValue("forever")) return parseForever();
			if (isValue("while")) return parseWhile();
			if (isValue("for")) return parseFor();
			if (isValue("wait")) return parseWait();
			if (isValue("Broadcast")) return parseBroadcast(false);
			if (isValue("BroadcastAndWait")) return parseBroadcast(true);
		}
		return parseExpressionStatement();
	}

	function parseIf(): IfStatementNode {
		advance();
		const negate = !!matchValue("not");
		expect("LPAREN");
		let condition = parseExpression();
		expect("RPAREN");
		if (negate) condition = { type: "UnaryExpression", operator: "!", expression: condition, prefix: true };

		const then = parseBody();
		const elseIf: IfStatementNode["elseIf"] = [];
		let elseBody: StatementNode[] | undefined;
		while (matchValue("else")) {
			if (isValue("if")) {
				const nested = parseIf();
				elseIf.push(
					{ condition: nested.condition, body: nested.then },
					...nested.elseIf
				);
				elseBody = nested.else;
				if (elseBody) break;
			} else {
				elseBody = parseBody();
				break;
			}
		}

		return { type: "IfStatement", condition, then, elseIf, else: elseBody };
	}

	function parseRepeat(): RepeatStatementNode {
		advance();
		let mode: RepeatStatementNode["mode"] = "times";
		let value: ExpressionNode | undefined;
		let condition: ExpressionNode | undefined;

		if (matchValue("until")) {
			mode = "until";
			expect("LPAREN");
			condition = parseExpression();
			expect("RPAREN");
		} else if (matchValue("while")) {
			mode = "while";
			expect("LPAREN");
			condition = parseExpression();
			expect("RPAREN");
		} else if (matchType("LPAREN")) {
			value = parseExpression();
			expect("RPAREN");
		} else {
			fail("Expected repeat count or 'until' condition");
		}

		return { type: "RepeatStatement", mode, value, condition, body: parseBlock() };
	}

	function parseForever(): RepeatStatementNode {
		advance();
		return { type: "RepeatStatement", mode: "forever", body: parseBlock() };
	}

	function parseWhile(): RepeatStatementNode {
		advance();
		expect("LPAREN");
		const condition = parseExpression();
		expect("RPAREN");
		return { type: "RepeatStatement", mode: "while", condition, body: parseBlock() };
	}

	function parseFor(): ForStatementNode {
		advance();
		expect("LPAREN");

		let initialization: ForStatementNode["initialization"] = null;
		if (current().type === "VAR" || current().type === "CONST") {
			initialization = parseVariable([], false);
		} else if (current().type !== "SEMICOLON") {
			initialization = parseExpression();
		}
		expect("SEMICOLON");

		const condition = current().type === "SEMICOLON" ? null : parseExpression();
		expect("SEMICOLON");
		const update = current().type === "RPAREN" ? null : parseExpression();
		expect("RPAREN");

		return { type: "ForStatement", initialization, condition, update, body: parseBlock() };
	}

	function parseWait(): WaitStatementNode {
		advance();
		if (matchValue("until")) {
			expect("LPAREN");
			const condition = parseExpression();
			expect("RPAREN");
			consumeTerminator();
			return { type: "WaitStatement", mode: "until", condition };
		}

		let duration: ExpressionNode | undefined;
		let unit: ExpressionNode | undefined;
		if (matchType("LPAREN")) {
			if (current().type !== "RPAREN") {
				duration = parseExpression();
				if (matchType("COMMA")) unit = parseExpression();
			}
			expect("RPAREN");
		}
		consumeTerminator();
		return { type: "WaitStatement", mode: "duration", duration, unit };
	}

	function parseBroadcast(wait: boolean): BroadcastStatementNode {
		advance();
		const message = expect("IDENT").value;
		consumeTerminator();
		return { type: "BroadcastStatement", message, wait };
	}

	function parseReturn(): ReturnStatementNode {
		advance();
		let value: ExpressionNode | undefined;
		if (
			current().type !== "SEMICOLON" &&
			current().type !== "RBRACE" &&
			current().type !== "EOF" &&
			current().line === tokens[i - 1].line
		) {
			value = parseExpression();
		}
		consumeTerminator();
		return { type: "ReturnStatement", value };
	}

	function parseExpressionStatement(): StatementNode {
		const expression = parseExpression();
		consumeTerminator();
		return { type: "ExpressionStatement", expression };
	}

	function consumeTerminator(): void {
		if (matchType("SEMICOLON")) return;
		if (current().type === "RBRACE" || current().type === "EOF") return;
		if (current().line > tokens[i - 1].line) return;
		fail("Expected ';' or a line break");
	}

	function parseExpression(): ExpressionNode {
		return parseAssignment();
	}

	function parseAssignment(): ExpressionNode {
		const target = parseLogicalOr();
		const operator = consumeOperator("=", "+=", "-=", "*=", "/=");
		if (operator) {
			const value = parseAssignment();
			return { type: "AssignmentExpression", target, operator, value } as AssignmentExpressionNode;
		}
		return target;
	}

	function parseLogicalOr(): ExpressionNode {
		let expression = parseLogicalAnd();
		while (consumeOperator("||")) {
			expression = binary("||", expression, parseLogicalAnd());
		}
		return expression;
	}

	function parseLogicalAnd(): ExpressionNode {
		let expression = parseEquality();
		while (consumeOperator("&&")) {
			expression = binary("&&", expression, parseEquality());
		}
		return expression;
	}

	function parseEquality(): ExpressionNode {
		let expression = parseRelational();
		while (true) {
			const operator = consumeOperator("==", "!=");
			if (!operator) break;
			expression = binary(operator, expression, parseRelational());
		}
		return expression;
	}

	function parseRelational(): ExpressionNode {
		let expression = parseAddition();
		while (true) {
			const operator = consumeOperator("<", ">", "<=", ">=");
			if (!operator) break;
			expression = binary(operator, expression, parseAddition());
		}

		if (isValue("is")) {
			advance();
			const negate = !!matchValue("not");
			const typeName = expect("IDENT").value;
			let bindingName: string | undefined;
			if (current().type === "IDENT") {
				bindingName = expect("IDENT").value;
			}
			const test: ExpressionNode = {
				type: "TypeTestExpression",
				expression,
				typeName,
				bindingName
			};
			return negate
				? { type: "UnaryExpression", operator: "!", expression: test, prefix: true }
				: test;
		}

		return expression;
	}

	function parseAddition(): ExpressionNode {
		let expression = parseMultiplication();
		while (true) {
			const operator = consumeOperator("+", "-");
			if (!operator) break;
			expression = binary(operator, expression, parseMultiplication());
		}
		return expression;
	}

	function parseMultiplication(): ExpressionNode {
		let expression = parseUnary();
		while (true) {
			const operator = consumeOperator("*", "/");
			if (!operator) break;
			expression = binary(operator, expression, parseUnary());
		}
		return expression;
	}

	function parseUnary(): ExpressionNode {
		const operator = consumeOperator("!", "-", "+");
		if (operator) {
			return { type: "UnaryExpression", operator, expression: parseUnary(), prefix: true };
		}
		if (matchValue("not")) {
			return { type: "UnaryExpression", operator: "!", expression: parseUnary(), prefix: true };
		}
		return parsePostfix();
	}

	function parsePostfix(): ExpressionNode {
		let expression = parsePrimary();

		while (true) {
			if (matchType("DOT")) {
				expression = {
					type: "MemberExpression",
					target: expression,
					name: expect("IDENT").value
				};
				continue;
			}

			if (matchType("LBRACKET")) {
				const index = parseExpression();
				expect("RBRACKET");
				expression = { type: "IndexExpression", target: expression, index };
				continue;
			}

			if (matchType("LPAREN")) {
				const args: ExpressionNode[] = [];
				while (current().type !== "RPAREN" && current().type !== "EOF") {
					args.push(parseExpression());
					if (!matchType("COMMA")) break;
				}
				expect("RPAREN");
				if (expression.type === "Identifier") {
					expression = { type: "CallExpression", name: expression.name, args };
				} else if (expression.type === "MemberExpression") {
					expression = {
						type: "MemberCallExpression",
						target: expression.target,
						name: expression.name,
						args
					};
				} else {
					fail("Only named functions and members can be called");
				}
				continue;
			}

			const operator = consumeOperator("++", "--");
			if (operator) {
				expression = {
					type: "UnaryExpression",
					operator,
					expression,
					prefix: false
				};
				continue;
			}

			break;
		}

		return expression;
	}

	function parsePrimary(): ExpressionNode {
		const token = current();

		if (token.type === "NUMBER") {
			advance();
			return { type: "NumberLiteral", value: token.value };
		}
		if (token.type === "STRING") {
			advance();
			return { type: "StringLiteral", value: token.value };
		}
		if (token.type === "empty") {
			advance();
			return { type: "empty", value: null };
		}
		if (token.type === "LPAREN") {
			advance();
			const expression = parseExpression();
			expect("RPAREN");
			return expression;
		}
		if (token.type === "LBRACE") return parseObjectLiteral();
		if (token.type === "FUNCTION") return parseFunctionLiteral();
		if (token.type === "MODIFIER") {
			const modifiers = parseModifiers();
			if (current().type === "FUNCTION") return parseFunctionLiteral(modifiers);
			fail("A modifier here must precede a function literal");
		}
		if (token.type === "IDENT") {
			advance();
			if (token.value === "call") {
				const event = expect("EVENT");
				const name = canonicalEventName(event.value);
				if (!name) fail(`Not a valid event '${event.value}'`);
				const args = parseOptionalCallArguments();
				return {
					type: "EventCallExpression",
					name: name === "Refresh" ? "refresh" : name,
					args
				};
			}
			if (token.value === "true" || token.value === "false") {
				return { type: "BooleanLiteral", value: token.value === "true" };
			}
			if (token.value === "null") return { type: "empty", value: null };
			return { type: "Identifier", name: token.value };
		}

		fail(`Unexpected token ${token.type}`);
	}

	function parseOptionalCallArguments(): ExpressionNode[] {
		if (!matchType("LPAREN")) return [];
		const args: ExpressionNode[] = [];
		while (current().type !== "RPAREN" && current().type !== "EOF") {
			args.push(parseExpression());
			if (!matchType("COMMA")) break;
		}
		expect("RPAREN");
		return args;
	}

	function parseObjectLiteral(): ExpressionNode {
		expect("LBRACE");
		const properties: { name: string; value: ExpressionNode }[] = [];
		while (current().type !== "RBRACE" && current().type !== "EOF") {
			const key = current().type === "STRING"
				? (advance() as Extract<Token, { type: "STRING" }>).value
				: expect("IDENT").value;
			expect("COLON");
			properties.push({ name: key, value: parseExpression() });
			if (!matchType("COMMA")) break;
		}
		expect("RBRACE");
		return { type: "ObjectLiteral", properties };
	}

	function consumeOperator(...operators: string[]): string | undefined {
		const token = current();
		if (token.type !== "OP" || !operators.includes(token.value)) return undefined;
		advance();
		return token.value;
	}

	function binary(operator: string, left: ExpressionNode, right: ExpressionNode): ExpressionNode {
		return { type: "BinaryExpression", operator, left, right };
	}
}
