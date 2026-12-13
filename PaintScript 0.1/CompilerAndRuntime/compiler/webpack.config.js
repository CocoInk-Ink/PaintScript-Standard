const path = require("node:path");

module.exports = {
	mode: "production",
	target: "web",
	entry: "./build/compiler.js",
	output: {
		path: path.resolve(__dirname, "dist"),
		filename: "output.js",
		library: {
			name: "compilePaintScript",
			type: "var",
			export: "compilePaintScript"
		}
	}
};
