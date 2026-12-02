// compiler.ts

import { lex } from "./lexer";
import { parse } from "./parser";

const code = `
#PaintScript 0.1
#Sprite Sprite_1

/* *
@Start {
	var a;

	a = 5;

	var b;
	b = function():* {};
}

/* */
@Keyup(key:KeyboardKey) {}
@Keydown(key:KeyboardKey) {}

// Any key up or down
@Keydown {}
@Keyup {}

@Keydown SpaceKey, UpArrowKey, WKey {}
@Keyup SpaceKey, UpArrowKey, WKey {}
/* */
`;

try {
	const tokens = lex(code);
	console.log("[");
	for (let t of tokens) {
		console.log("", "", "", "", t);
	}
	console.log("]");

	const program = parse(tokens);

	console.log(
		JSON.stringify(
			program,
			null,
			4
		)
	);
} catch (error) {
	console.log(error);
}