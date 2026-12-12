export type ProgramNode = {
	type: "Program";
	options: {
		name: string;
		value: string;
	}[];
	declarations: DeclarationNode[];
};

export type DeclarationNode =
	| EventHandlerNode
	| FunctionDeclarationNode
	| VariableDeclarationNode;

export type StatementNode =
	| VariableDeclarationNode
	| FunctionDeclarationNode
	| IfStatementNode
	| RepeatStatementNode
	| ForStatementNode
	| WaitStatementNode
	| BroadcastStatementNode
	| ReturnStatementNode
	| ExpressionStatementNode;

export type EventHandlerNode = {
	type: "EventHandler";
	name: string;
	params: ParameterNode[];
	filters: ExpressionNode[];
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
};

export type FunctionDeclarationNode = {
	type: "FunctionDeclaration";
	name: string;
	returnType: string;
	modifiers: string[];
	params: ParameterNode[];
	body: StatementNode[];
};

export type IfStatementNode = {
	type: "IfStatement";
	condition: ExpressionNode;
	then: StatementNode[];
	elseIf: {
		condition: ExpressionNode;
		body: StatementNode[];
	}[];
	else?: StatementNode[];
};

export type RepeatStatementNode = {
	type: "RepeatStatement";
	mode: "times" | "until" | "while" | "forever";
	value?: ExpressionNode;
	condition?: ExpressionNode;
	body: StatementNode[];
};

export type ForStatementNode = {
	type: "ForStatement";
	initialization: VariableDeclarationNode | ExpressionNode | null;
	condition: ExpressionNode | null;
	update: ExpressionNode | null;
	body: StatementNode[];
};

export type WaitStatementNode = {
	type: "WaitStatement";
	mode: "duration" | "until";
	duration?: ExpressionNode;
	unit?: ExpressionNode;
	condition?: ExpressionNode;
};

export type BroadcastStatementNode = {
	type: "BroadcastStatement";
	message: string;
	wait: boolean;
};

export type ReturnStatementNode = {
	type: "ReturnStatement";
	value?: ExpressionNode;
};

export type ExpressionStatementNode = {
	type: "ExpressionStatement";
	expression: ExpressionNode;
};

export type ExpressionNode =
	| NumberLiteralNode
	| StringLiteralNode
	| BooleanLiteralNode
	| FunctionLiteralNode
	| IdentifierNode
	| CallExpressionNode
	| MemberCallExpressionNode
	| MemberExpressionNode
	| IndexExpressionNode
	| ObjectLiteralNode
	| BinaryExpressionNode
	| UnaryExpressionNode
	| TypeTestExpressionNode
	| EventCallExpressionNode
	| AssignmentExpressionNode
	| EmptyLiteralNode;

export type CallExpressionNode = {
	type: "CallExpression";
	name: string;
	args: ExpressionNode[];
};

export type MemberCallExpressionNode = {
	type: "MemberCallExpression";
	target: ExpressionNode;
	name: string;
	args: ExpressionNode[];
};

export type MemberExpressionNode = {
	type: "MemberExpression";
	target: ExpressionNode;
	name: string;
};

export type IndexExpressionNode = {
	type: "IndexExpression";
	target: ExpressionNode;
	index: ExpressionNode;
};

export type ObjectLiteralNode = {
	type: "ObjectLiteral";
	properties: {
		name: string;
		value: ExpressionNode;
	}[];
};

export type BinaryExpressionNode = {
	type: "BinaryExpression";
	operator: string;
	left: ExpressionNode;
	right: ExpressionNode;
};

export type UnaryExpressionNode = {
	type: "UnaryExpression";
	operator: string;
	expression: ExpressionNode;
	prefix: boolean;
};

export type TypeTestExpressionNode = {
	type: "TypeTestExpression";
	expression: ExpressionNode;
	typeName: string;
	bindingName?: string;
};

export type EventCallExpressionNode = {
	type: "EventCallExpression";
	name: string;
	args: ExpressionNode[];
};

export type AssignmentExpressionNode = {
	type: "AssignmentExpression";
	target: ExpressionNode;
	operator: string;
	value: ExpressionNode;
};

export type FunctionLiteralNode = {
	type: "FunctionLiteral";
	returnType: string;
	modifiers: string[];
	params: ParameterNode[];
	body: StatementNode[];
};

export type NumberLiteralNode = {
	type: "NumberLiteral";
	value: number;
};

export type StringLiteralNode = {
	type: "StringLiteral";
	value: string;
};

export type BooleanLiteralNode = {
	type: "BooleanLiteral";
	value: boolean;
};

export type IdentifierNode = {
	type: "Identifier";
	name: string;
};

export type EmptyLiteralNode = {
	type: "empty";
	value: null;
};
