// ast.ts

export type ProgramNode = {
	type: "Program";

	options: {
		name: string;
		value: string;
	}[];

	declarations: DeclarationNode[];
}

// Top level declarations
export type DeclarationNode =
	| EventHandlerNode
	| FunctionDeclarationNode
	| VariableDeclarationNode;

export type StatementNode =
	| VariableDeclarationNode
	| FunctionDeclarationNode
	| ReturnStatementNode
	| ExpressionStatementNode;

export type ReturnStatementNode = {
	type: "ReturnStatement";
	value: ExpressionNode;
};

export type ExpressionStatementNode = {
	type: "ExpressionStatement";
	expression: ExpressionNode;
};

export type EventHandlerNode = {
	type: "EventHandler";
	name: string; // Event name
	params: ParameterNode[]; filters: string[]; // Basically do the same thing in a way same.
	body: StatementNode[];
};

export type VariableDeclarationNode = {
	type: "VariableDeclaration";
	name: string;
	varType: string;
	value: ExpressionNode;
	modifiers: string[];
};

export type ParameterNode = {
	name: string;
	paramType: string;
	defaultValue?: ExpressionNode | null;
}

export type FunctionDeclarationNode = {
	type: "FunctionDeclaration";
	name: string;
	returnType: string;
	modifiers: string[];
	params: ParameterNode[];
	body: StatementNode[];
};

export type FunctionLiteralNode = {
	type: "FunctionLiteral";
	returnType: string;
	modifiers: string[];
	params: ParameterNode[];
	body: StatementNode[];
};

export type ExpressionNode =
	| NumberLiteralNode
	| StringLiteralNode
	| FunctionLiteralNode
	| IdentifierNode
	| CallExpressionNode
	| BinaryExpressionNode
	| EventCallExpressionNode
	| AssignmentExpressionNode
	| NullType;

export type CallExpressionNode = {
	type: "CallExpression";
	name: string;
	args: ExpressionNode[];
};

export type EventCallExpressionNode = {
	type: "EventCallExpression";
	name: string;
};

export type BinaryExpressionNode = {
	type: "BinaryExpression";
	operator: "+" | "-" | "*" | "/";
	left: ExpressionNode;
	right: ExpressionNode;
};

export type AssignmentExpressionNode = {
	type: "AssignmentExpression";
	target: IdentifierNode;
	value: ExpressionNode;
};

export type NumberLiteralNode = {
	type: "NumberLiteral";
	value: number;
};

export type StringLiteralNode = {
	type: "StringLiteral";
	value: string;
};

export type IdentifierNode = {
	type: "Identifier";
	name: string;
};

export type NullType = {
	type: "empty";
	value: null | undefined;
}