import path from 'node:path';
import { fileURLToPath, URL } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const allowed = {
  'battle-core': [],
  data: ['battle-core'],
  sim: ['battle-core', 'data'],
  client: ['battle-core', 'data', 'save'],
  server: ['battle-core', 'data'],
};

function packageAt(filename) {
  return /^(?:packages|apps)\/([^/]+)/.exec(
    path.relative(root, filename).split(path.sep).join('/'),
  )?.[1];
}

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      forbidden: '{{owner}} 不允许这样引用 {{source}}。请检查技术架构 §3 的包依赖方向。',
    },
  },
  create(context) {
    const owner = packageAt(context.filename);
    if (!Object.hasOwn(allowed, owner)) return {};

    function check(node, source, typeOnly) {
      if (typeof source !== 'string') {
        if (owner === 'battle-core')
          context.report({ node, messageId: 'forbidden', data: { owner, source: '动态路径' } });
        return;
      }
      const local = source.startsWith('.') || path.isAbsolute(source);
      const target = local
        ? packageAt(path.resolve(path.dirname(context.filename), source))
        : /^@wanlinglu\/([^/]+)/.exec(source)?.[1];
      if (target === owner) return;
      if (target && allowed[owner].includes(target) && (owner !== 'data' || typeOnly)) return;
      if (!target && !local && owner !== 'battle-core' && (owner !== 'data' || source === 'zod'))
        return;
      context.report({ node, messageId: 'forbidden', data: { owner, source } });
    }

    return {
      'ImportDeclaration, ExportNamedDeclaration, ExportAllDeclaration'(node) {
        if (node.source)
          check(node, node.source.value, node.importKind === 'type' || node.exportKind === 'type');
      },
      ImportExpression(node) {
        check(node, node.source.value, false);
      },
      TSImportType(node) {
        check(node, node.source?.value ?? node.argument?.literal?.value, true);
      },
      'CallExpression[callee.name="require"]'(node) {
        check(node, node.arguments[0]?.value, false);
      },
    };
  },
};
