// analyze.ts

import { lex } from "./lexer";
import { parse } from "./parser";
import { ParseError } from "./parseError";

export { ParseError };

export interface Diagnostic {
    severity: "error" | "warning";
    message: string;
    line: number;
    column: number;
    length: number;
}

export interface CompletionItem {
    label: string;
    kind: string;
}

export interface AnalysisResult {
    diagnostics: Diagnostic[];
    completions: CompletionItem[];
}

export function analyzeScript(
    spriteName: string,
    instanceName: string,
    source: string,
    filename: string
): string {

    const result: AnalysisResult = {
        diagnostics: [],
        completions: []
    };

    try {
        const tokens = lex(source);
        const program = parse(tokens);

        const declaredSprite =
            program.options.find(o => o.name === "Sprite")
                ?.value
                .trim();

        if (!declaredSprite) {
            result.diagnostics.push({
                severity: "error",
                message: "Missing #Sprite metadata.",
                line: 0,
                column: 0,
                length: 7
            });
        }
        else if (declaredSprite !== instanceName) {
            result.diagnostics.push({
                severity: "error",
                message:
                    `Instance name '${instanceName}' does not match sprite metadata '${declaredSprite}'.`,
                line: 0,
                column: 0,
                length: declaredSprite.length
            });
        }

        if (!program.options.some(o => o.name === "PaintScript")) {
            result.diagnostics.push({
                severity: "error",
                message: "Missing #PaintScript metadata.",
                line: 0,
                column: 0,
                length: 11
            });
        }
    }
    catch (error) {
        if (error instanceof ParseError) {
            result.diagnostics.push({
                severity: "error",
                message: error.message,
                line: error.line,
                column: error.column,
                length: error.length
            });
            return JSON.stringify(result);
        }

        result.diagnostics.push({
            severity: "error",
            message:
                error instanceof Error
                    ? error.message
                    : String(error),
            line: 0,
            column: 0,
            length: 1
        });
    }

    return JSON.stringify(result);
}