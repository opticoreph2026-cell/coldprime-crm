/**
 * Split a PostgreSQL script into individual statements.
 *
 * This is intentionally a small lexer rather than a regex split: migration
 * files contain `DO $$ ... $$` blocks, quoted semicolons, dollar-quoted
 * function bodies, comments, and escaped quotes. Splitting on `;` alone
 * corrupts those constructs and silently applies partial migrations.
 */

export function splitSqlStatements(sql: string): string[] {
  const statements: string[] = [];
  const length = sql.length;
  let start = 0;
  let i = 0;

  const push = (end: number) => {
    const statement = sql.slice(start, end).trim();
    if (statement && !isCommentOnly(statement)) statements.push(statement);
    start = end;
  };

  while (i < length) {
    const char = sql[i];
    const next = sql[i + 1];

    if (char === "-" && next === "-") {
      i += 2;
      while (i < length && sql[i] !== "\n" && sql[i] !== "\r") i++;
      continue;
    }

    if (char === "/" && next === "*") {
      i = skipBlockComment(sql, i);
      continue;
    }

    if (char === "'") {
      i = skipSingleQuoted(sql, i);
      continue;
    }

    if (char === '"') {
      i = skipDoubleQuoted(sql, i);
      continue;
    }

    if (char === "$") {
      const tag = readDollarTag(sql, i);
      if (tag) {
        const close = sql.indexOf(tag, i + tag.length);
        i = close === -1 ? length : close + tag.length;
        continue;
      }
    }

    if (char === ";") {
      push(i + 1);
      i++;
      continue;
    }

    i++;
  }

  push(length);
  return statements;
}

function isCommentOnly(text: string): boolean {
  let i = 0;
  const length = text.length;

  while (i < length) {
    if (/\s/.test(text[i])) {
      i++;
      continue;
    }
    if (text[i] === "-" && text[i + 1] === "-") {
      i += 2;
      while (i < length && text[i] !== "\n" && text[i] !== "\r") i++;
      continue;
    }
    if (text[i] === "/" && text[i + 1] === "*") {
      i = skipBlockComment(text, i);
      continue;
    }
    return false;
  }

  return true;
}

function skipBlockComment(sql: string, start: number): number {
  // PostgreSQL block comments nest.
  let depth = 1;
  let i = start + 2;
  while (i < sql.length && depth > 0) {
    if (sql[i] === "/" && sql[i + 1] === "*") {
      depth++;
      i += 2;
    } else if (sql[i] === "*" && sql[i + 1] === "/") {
      depth--;
      i += 2;
    } else {
      i++;
    }
  }
  return i;
}

function skipSingleQuoted(sql: string, start: number): number {
  const backslashEscapes = hasEscapePrefix(sql, start);
  let i = start + 1;

  while (i < sql.length) {
    if (backslashEscapes && sql[i] === "\\") {
      i += 2;
      continue;
    }
    if (sql[i] === "'") {
      if (sql[i + 1] === "'") {
        i += 2;
        continue;
      }
      return i + 1;
    }
    i++;
  }

  return sql.length;
}

function skipDoubleQuoted(sql: string, start: number): number {
  let i = start + 1;

  while (i < sql.length) {
    if (sql[i] === '"') {
      if (sql[i + 1] === '"') {
        i += 2;
        continue;
      }
      return i + 1;
    }
    i++;
  }

  return sql.length;
}

function hasEscapePrefix(sql: string, quoteIndex: number): boolean {
  if (quoteIndex === 0) return false;
  const prefix = sql[quoteIndex - 1];
  if (prefix !== "E" && prefix !== "e") return false;
  if (quoteIndex === 1) return true;
  return !/[A-Za-z0-9_$]/.test(sql[quoteIndex - 2]);
}

function readDollarTag(sql: string, start: number): string | null {
  // sql[start] === "$". A tag is `$$` or `$name$` where name starts with a
  // letter/underscore. `$1` is a bind parameter, not a quote.
  let i = start + 1;
  if (sql[i] === "$") return "$$";
  if (!/[A-Za-z_]/.test(sql[i] ?? "")) return null;

  i++;
  while (i < sql.length && /[A-Za-z0-9_]/.test(sql[i])) i++;
  if (sql[i] !== "$") return null;
  return sql.slice(start, i + 1);
}
