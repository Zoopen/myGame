import { z } from 'zod';
import { loadTables } from './index.ts';

try {
  const tables = loadTables();
  console.log(
    `数据校验通过，共 ${Object.keys(tables).length} 张表，${tables.species.length} 个物种，${tables.skills.length} 个技能，${tables.stages.length} 个关卡。`,
  );
} catch (error) {
  if (!(error instanceof z.ZodError)) throw error;
  for (const issue of error.issues) {
    console.error(`${issue.path.join('.')}: ${issue.message}`);
  }
  process.exitCode = 1;
}
