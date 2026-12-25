import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const TEXT_ATTRIBUTES = new Set(["aria-label", "aria-description", "aria-roledescription", "alt", "title", "placeholder", "label", "closeLabel"]);
const HAS_LETTERS = /\p{L}{2,}/u;

function flatten(node, prefix = "", out = new Map()) {
  for (const [key, value] of Object.entries(node)) {
    const name = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object") flatten(value, name, out);
    else out.set(name, String(value));
  }
  return out;
}

// argument names of an ICU message, so both languages use the same ones
function argumentsOf(message) {
  const names = new Set();
  for (const match of message.matchAll(/\{\s*(\w+)\s*(?=[,}])/g)) names.add(match[1]);
  for (const match of message.matchAll(/<(\w+)>/g)) names.add(`<${match[1]}>`);
  return [...names].sort().join(",");
}

function sourceFiles(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name));
}

// "a.b" stays as is; `status.${x}` becomes "status." and only needs a matching prefix
function keyOf(node) {
  if (ts.isStringLiteralLike(node)) return { key: node.text, dynamic: false };
  if (ts.isTemplateExpression(node)) return { key: node.head.text, dynamic: true };
  return null;
}

function translatorNamespace(node) {
  let call = node;
  if (ts.isAwaitExpression(call)) call = call.expression;
  if (!ts.isCallExpression(call) || !["useTranslations", "getTranslations"].includes(call.expression.getText())) return null;
  const [argument] = call.arguments;
  return argument && ts.isStringLiteralLike(argument) ? argument.text : "";
}

// literals an expression can render, including both sides of a condition
function shownTexts(node) {
  if (ts.isParenthesizedExpression(node)) return shownTexts(node.expression);
  if (ts.isConditionalExpression(node)) return [...shownTexts(node.whenTrue), ...shownTexts(node.whenFalse)];
  if (ts.isBinaryExpression(node)) {
    const operator = node.operatorToken.kind;
    if (operator === ts.SyntaxKind.AmpersandAmpersandToken) return shownTexts(node.right);
    if ([ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.PlusToken].includes(operator)) return [...shownTexts(node.left), ...shownTexts(node.right)];
    return [];
  }
  const text = ts.isTemplateExpression(node) ? node.head.text + node.templateSpans.map((span) => span.literal.text).join("") : ts.isStringLiteralLike(node) ? node.text : "";
  return HAS_LETTERS.test(text) ? [text] : [];
}

function checkFile(file, keys, report) {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const at = (node) => `${file.replaceAll("\\", "/")}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;

  const visit = (node, scope) => {
    let names = scope;
    if (ts.isBlock(node) || ts.isSourceFile(node)) {
      names = new Map(scope);
      for (const statement of node.statements) {
        if (!ts.isVariableStatement(statement)) continue;
        for (const declaration of statement.declarationList.declarations) {
          if (!declaration.initializer) continue;
          const namespace = translatorNamespace(declaration.initializer);
          if (namespace !== null && ts.isIdentifier(declaration.name)) names.set(declaration.name.text, namespace);
          // const [locale, t] = await Promise.all([getLocale(), getTranslations("x")])
          const inner = ts.isAwaitExpression(declaration.initializer) ? declaration.initializer.expression : declaration.initializer;
          if (ts.isArrayBindingPattern(declaration.name) && ts.isCallExpression(inner) && inner.arguments[0] && ts.isArrayLiteralExpression(inner.arguments[0])) {
            inner.arguments[0].elements.forEach((element, index) => {
              const binding = declaration.name.elements[index];
              const found = translatorNamespace(element);
              if (found !== null && binding && ts.isBindingElement(binding)) names.set(binding.name.getText(), found);
            });
          }
        }
      }
    }

    if (ts.isCallExpression(node) && node.arguments[0]) {
      const callee = ts.isPropertyAccessExpression(node.expression) && ["rich", "has", "raw", "markup"].includes(node.expression.name.text) ? node.expression.expression : node.expression;
      const inline = ts.isParenthesizedExpression(callee) ? translatorNamespace(callee.expression) : null;
      const namespace = inline ?? (ts.isIdentifier(callee) ? names.get(callee.text) : undefined);
      const used = namespace === undefined || namespace === null ? null : keyOf(node.arguments[0]);
      if (used) {
        const full = namespace ? `${namespace}.${used.key}` : used.key;
        const found = used.dynamic ? [...keys].some((key) => key.startsWith(full)) : keys.has(full);
        if (!found) report(`${at(node)} missing key "${full}${used.dynamic ? "*" : ""}"`);
      }
    }

    if (ts.isJsxText(node) && HAS_LETTERS.test(node.text)) report(`${at(node)} hardcoded text "${node.text.trim().slice(0, 40)}"`);
    if (ts.isJsxExpression(node) && node.expression && !ts.isJsxAttribute(node.parent)) {
      for (const text of shownTexts(node.expression)) report(`${at(node)} hardcoded text "${text.slice(0, 40)}"`);
    }
    if (ts.isJsxAttribute(node) && TEXT_ATTRIBUTES.has(node.name.getText()) && node.initializer) {
      const value = ts.isJsxExpression(node.initializer) ? node.initializer.expression : node.initializer;
      for (const text of value ? shownTexts(value) : []) report(`${at(node)} hardcoded ${node.name.getText()} "${text.slice(0, 40)}"`);
    }
    ts.forEachChild(node, (child) => visit(child, names));
  };
  visit(source, new Map());
}

export function checkI18n(root) {
  const problems = [];
  const [en, id] = ["en", "id"].map((locale) => flatten(JSON.parse(readFileSync(path.join(root, "messages", `${locale}.json`), "utf8"))));
  for (const [key, message] of en) {
    if (!id.has(key)) problems.push(`id.json is missing "${key}"`);
    else if (argumentsOf(message) !== argumentsOf(id.get(key))) problems.push(`"${key}" uses different arguments in en and id`);
    if (!message.trim()) problems.push(`en.json has an empty "${key}"`);
  }
  for (const [key, message] of id) {
    if (!en.has(key)) problems.push(`en.json is missing "${key}"`);
    if (!message.trim()) problems.push(`id.json has an empty "${key}"`);
  }
  const files = sourceFiles(path.join(root, "src"));
  for (const file of files) checkFile(file, new Set(en.keys()), (problem) => problems.push(problem));
  return { problems, keys: en.size, files: files.length };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { problems, keys, files } = checkI18n(process.cwd());
  for (const problem of problems) console.error(problem);
  console.log(`i18n: ${keys} keys, ${files} files, ${problems.length} problems`);
  process.exitCode = problems.length ? 1 : 0;
}
