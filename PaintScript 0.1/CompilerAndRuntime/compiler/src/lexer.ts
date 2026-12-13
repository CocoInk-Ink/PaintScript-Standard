// lexer.ts
// Compile to a json ir that gets linked then interpreted by a vm
// This file compiles a single file at a time.

// @ts-ignore

import type { Token } from "./tokens.js";
import { ParseError } from "./parseError.js";

function isDigit(c: string): boolean {
	return c >= "0" && c <= "9";
}

function isAlpha(c: string): boolean {
	return (
		(c >= "a" && c <= "z") ||
		(c >= "A" && c <= "Z") ||
		c === "_"
	);
}

function isWhitespace(c: string): boolean {
	return c === " " ||
		c === "\t" ||
		c === "\n" ||
		c === "\r";
}

function isNewline(c: string): boolean {
	return c === "\n";
}

function makeToken<T extends Token>(
	token: T
): T {
	return token;
}

export function lex(source: string): Token[] {
	const tokens: Token[] = [];

	let i = 0;
	let line = 1;
	let column = 1;

	let terminated = true;
	let stringStartLine = 1;
	let stringStartColumn = 1;
	let stringStartPosition = 0;

	while (i < source.length) {
		const c = source[i];

		// Skip whitespace
		if (c === "\n") {
			line++;
			column = 1;
			i++;
			continue;
		}

		if (c === " " || c === "\t" || c === "\r") {
			i++;
			column++;
			continue;
		}

		// Single line comments
		if (
			c === "/" &&
			source[i + 1] === "/"
		) {
			while (
				i < source.length &&
				source[i] !== "\n"
			) {
				i++;
				column++;
			}

			continue;
		}

		// Multi-line comments
		if (
			c === "/" &&
			source[i + 1] === "*"
		) {
			const startLine = line;
			const startColumn = column;
			const startPosition = i;
			i += 2;
			column += 2;

			while (
				i < source.length &&
				!(source[i] === "*" && source[i + 1] === "/")
			) {
				if (source[i] === "\n") {
					line++;
					column = 1;
				} else {
					column++;
				}

				i++;
			}

			if (i >= source.length) {
				throw new ParseError(
					"Unterminated multi-line comment",
					startLine,
					startColumn,
					Math.max(source.length - startPosition, 1)
				);
			}

			i += 2;
			column += 2;

			continue;
		}

		const operator = [
			"==", "!=", "<=", ">=", "&&", "||",
			"++", "--", "+=", "-=", "*=", "/=",
			"!", "+", "-", "*", "/", "=", "<", ">"
		].find(value => source.startsWith(value, i));

		if (operator) {
			tokens.push({
				type: "OP",
				value: operator,
				line,
				column,
				position: i
			});
			i += operator.length;
			column += operator.length;
			continue;
		}

		// PaintScript options like version and current sprite.
		if (c === "#") {
			const startLine = line;
			const startColumn = column;
			const startPosition = i;

			i++;
			column++;

			// Key

			let value = "";

			while (
				i < source.length &&
				!isWhitespace(source[i])
			) {
				value += source[i];
				i++;
				column++;
			}

			tokens.push({
				type: "OPTION",
				value,
				line: startLine,
				column: startColumn,
				position: startPosition
			});

			// Value

			value = "";

			// Skip empty space
			while (
				i < source.length &&
				(source[i] === " " || source[i] === "\t")
			) {
				i++;
				column++;
			}

			const startLine2 = line;
			const startColumn2 = column;
			const startPosition2 = i;

			while (i < source.length &&
				!isNewline(source[i])
			) {
				value += source[i];
				i++;
				column++;
			}

			tokens.push({
				type: "IDENT",
				value,
				line: startLine2,
				column: startColumn2,
				position: startPosition2
			})

			continue;
		}

		// Event names
		if (c === "@") {
			const startLine = line;
			const startColumn = column;
			const startPosition = i;

			i++;
			column++;

			let name = "";

			while (
				i < source.length &&
				(isAlpha(source[i]) || isDigit(source[i]))
			) {
				name += source[i];
				i++;
				column++;
			}

			tokens.push({
				type: "EVENT",
				value: name,
				line: startLine,
				column: startColumn,
				position: startPosition
			});

			continue;
		}

		// Strings
		if (c === '"' || c === "'") {
			const startLine = line;
			const startColumn = column;
			const startPosition = i;

			terminated = false;
			stringStartLine = startLine;
			stringStartColumn = startColumn;
			stringStartPosition = startPosition;

			const quote = c;

			i++;
			column++;

			let value = "";

			while (i < source.length) {
				const current = source[i];

				if (current === "\\") {
					i++;
					column++;

					if (i >= source.length)
						throw new ParseError(
							`Invalid escape sequence at line ${line}, column ${column}`,
							line,
							column,
							1
						);

					value += source[i];

					i++;
					column++;

					continue;
				}

				if (current === quote) {
					terminated = true;
					i++;
					column++;
					break;
				}

				if (current === "\n") {
					line++;
					column = 1;
				} else {
					column++;
				}

				value += current;
				i++;
			}

			tokens.push({
				type: "STRING",
				value,
				line: startLine,
				column: startColumn,
				position: startPosition
			});

			continue;
		}

		// Numbers
		if (isDigit(c)) {
			const startLine = line;
			const startColumn = column;
			const startPosition = i;

			let value = "";

			while (i < source.length && isDigit(source[i])) {
				value += source[i];
				i++;
				column++;
			}

			if (source[i] === "." && isDigit(source[i + 1] ?? "")) {
				value += source[i];
				i++;
				column++;
				while (i < source.length && isDigit(source[i])) {
					value += source[i];
					i++;
					column++;
				}
			}

			tokens.push({
				type: "NUMBER",
				value: parseFloat(value),
				line: startLine,
				column: startColumn,
				position: startPosition
			});

			continue;
		}

		// Identifiers
		if (isAlpha(c)) {
			const startLine = line;
			const startColumn = column;
			const startPosition = i;

			let value = "";

			while (
				i < source.length &&
				(isAlpha(source[i]) || isDigit(source[i]))
			) {
				value += source[i];
				i++;
				column++;
			}

			// Parse keywords
			switch (value) {
				case "var":
					tokens.push({
						type: "VAR",
						line: startLine,
						column: startColumn,
						position: startPosition
					});
					break;

				case "const":
					tokens.push({
						type: "CONST",
						line: startLine,
						column: startColumn,
						position: startPosition
					});
					break;

				case "function":
					tokens.push({
						type: "FUNCTION",
						line: startLine,
						column: startColumn,
						position: startPosition
					});
					break;

				case "return":
					tokens.push({
						type: "RETURN",
						line: startLine,
						column: startColumn,
						position: startPosition
					});
					break;

				case "class":
					tokens.push({
						type: "CLASSDEF",
						line: startLine,
						column: startColumn,
						position: startPosition
					});
					break;

				case "empty":
					tokens.push({
						type: "empty",
						value: null,
						line: startLine,
						column: startColumn,
						position: startPosition
					});
					break;

				// Modifiers
				case "public":
					tokens.push({
						type: "MODIFIER",
						value: "public",
						line: startLine,
						column: startColumn,
						position: startPosition
					});
					break;

				case "private":
					tokens.push({
						type: "MODIFIER",
						value: "private",
						line: startLine,
						column: startColumn,
						position: startPosition
					});
					break;

				case "global":
					tokens.push({
						type: "MODIFIER",
						value: "global",
						line: startLine,
						column: startColumn,
						position: startPosition
					});
					break;

				case "strict":
					tokens.push({
						type: "MODIFIER",
						value: "strict",
						line: startLine,
						column: startColumn,
						position: startPosition
					});
					break;

				// Identifier
				default:
					tokens.push({
						type: "IDENT",
						value,
						line: startLine,
						column: startColumn,
						position: startPosition
					});
			}

			continue;
		}

		// Single-character symbols
		switch (c) {
			case "(":
				tokens.push({
					type: "LPAREN",
					value: "(",
					line,
					column,
					position: i
				});
				break;

			case ")":
				tokens.push({
					type: "RPAREN",
					value: ")",
					line,
					column,
					position: i
				});
				break;

			case "{":
				tokens.push({
					type: "LBRACE",
					value: "{",
					line,
					column,
					position: i
				});
				break;

			case "}":
				tokens.push({
					type: "RBRACE",
					value: "}",
					line,
					column,
					position: i
				});
				break;

			case "[":
				tokens.push({
					type: "LBRACKET",
					value: "[",
					line,
					column,
					position: i
				});
				break;

			case "]":
				tokens.push({
					type: "RBRACKET",
					value: "]",
					line,
					column,
					position: i
				});
				break;

			case ":":
				tokens.push({
					type: "COLON",
					value: ":",
					line,
					column,
					position: i
				});
				break;

			case ";":
				tokens.push({
					type: "SEMICOLON",
					value: ";",
					line,
					column,
					position: i
				});
				break;

			case ",":
				tokens.push({
					type: "COMMA",
					value: ",",
					line,
					column,
					position: i
				});
				break;

			case ".":
				tokens.push({
					type: "DOT",
					value: ".",
					line,
					column,
					position: i
				});
				break;

			default:
				throw new ParseError(
					`Unexpected character '${c}' at line ${line}, column ${column}`,
					line,
					column,
					1
				);
		}

		i++;
		column++;
	}

	if (!terminated) {
		throw new ParseError(
			"Unterminated string literal",
			stringStartLine,
			stringStartColumn,
			Math.max(source.length - stringStartPosition, 1)
		);
	}

	tokens.push({
		type: "EOF",
		line,
		column,
		position: i
	});

	return tokens;
}