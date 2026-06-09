/**
 * 行级中文注释：backend 全部 .js；frontend 的 .ts 全行；.tsx 仅非 JSX 行（含 < 或 > 的行跳过，避免破坏语法）
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

function describeLine(line) {
  const t = line.trim();
  if (!t) return null;
  if (t === '{') return '开始代码块';
  if (t === '}' || t === '};' || t === '},' || t === '});') return '结束代码块';
  if (t.startsWith('import ')) return `导入 ${t.slice(7, 65)}`;
  if (t.startsWith('export default')) return '默认导出';
  if (t.startsWith('export ')) return `导出 ${t.slice(7, 55)}`;
  if (/^(const|let|var)\s/.test(t)) {
    const m = t.match(/^(?:const|let|var)\s+([\w$]+)/);
    return m ? `声明 ${m[1]}` : '声明变量';
  }
  if (/^(async\s+)?function\s/.test(t)) {
    const m = t.match(/function\s+([\w$]+)/);
    return m ? `函数 ${m[1]}` : '定义函数';
  }
  if (t.startsWith('return')) return '返回';
  if (t.startsWith('if ')) return '条件判断';
  if (t.includes('else if')) return '否则若';
  if (t.startsWith('else')) return '否则';
  if (t.startsWith('for ') || t.startsWith('while ')) return '循环';
  if (t.startsWith('try')) return 'try';
  if (t.startsWith('catch')) return 'catch';
  if (t.startsWith('await ')) return 'await';
  if (t.startsWith('console.')) return '日志';
  if (t.startsWith('router.')) return '路由';
  if (t.startsWith('res.')) return '写响应';
  if (t.startsWith('req.')) return '读请求';
  if (t.startsWith('useEffect')) return '副作用';
  if (t.startsWith('useState')) return '状态';
  if (t.startsWith('module.exports')) return '导出模块';
  if (t.startsWith('require(')) return '引入模块';
  return `执行 ${t.slice(0, 42)}${t.length > 42 ? '…' : ''}`;
}

function lineHasComment(line, prevLine) {
  const t = line.trim();
  if (!t) return true;
  if (t.startsWith('//') || t.startsWith('/*') || t.startsWith('*') || t.startsWith('*/')) return true;
  const idx = line.indexOf('//');
  if (idx > 0 && !line.slice(0, idx).includes('://')) return true;
  if (prevLine?.trim().startsWith('//')) return true;
  return false;
}

function isJsxLine(line) {
  const t = line.trim();
  return t.includes('<') || t.includes('>') || t.startsWith('{/*');
}

function annotateContent(raw, mode) {
  const lines = raw.split('\n');
  const out = [];
  let changed = false;
  let inBlockDoc = false;

  for (const line of lines) {
    const t = line.trim();
    const prev = out.length ? out[out.length - 1] : '';

    if (t.startsWith('/**')) inBlockDoc = true;
    if (inBlockDoc) {
      out.push(line);
      if (t.includes('*/')) inBlockDoc = false;
      continue;
    }

    if (mode === 'tsx' && isJsxLine(line)) {
      out.push(line);
      continue;
    }

    if (lineHasComment(line, prev)) {
      out.push(line);
      continue;
    }

    const desc = describeLine(line);
    if (!desc) {
      out.push(line);
      continue;
    }

    changed = true;
    const indent = line.slice(0, line.length - line.trimStart().length);
    if (mode === 'js') {
      out.push(`${line.trimEnd()} // ${desc}`);
    } else {
      out.push(`${indent}// ${desc}`);
      out.push(line);
    }
  }
  return { text: out.join('\n'), changed };
}

function walk(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full, acc);
    else acc.push(full);
  }
  return acc;
}

const backendFiles = walk(path.join(ROOT, 'backend-node', 'src')).filter((f) => f.endsWith('.js'));
const frontendTs = walk(path.join(ROOT, 'frontend', 'src')).filter((f) => f.endsWith('.ts'));
const frontendTsx = walk(path.join(ROOT, 'frontend', 'src')).filter((f) => f.endsWith('.tsx'));

let n = 0;
for (const f of backendFiles) {
  const { text, changed } = annotateContent(fs.readFileSync(f, 'utf8'), 'js');
  if (changed) {
    fs.writeFileSync(f, text);
    n++;
    console.log('js', path.relative(ROOT, f));
  }
}
for (const f of frontendTs) {
  const { text, changed } = annotateContent(fs.readFileSync(f, 'utf8'), 'ts');
  if (changed) {
    fs.writeFileSync(f, text);
    n++;
    console.log('ts', path.relative(ROOT, f));
  }
}
for (const f of frontendTsx) {
  const { text, changed } = annotateContent(fs.readFileSync(f, 'utf8'), 'tsx');
  if (changed) {
    fs.writeFileSync(f, text);
    n++;
    console.log('tsx-logic', path.relative(ROOT, f));
  }
}
console.log(`done ${n} files`);
