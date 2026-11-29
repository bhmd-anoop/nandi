#!/usr/bin/env node
import { scaffoldProject, createModule, createEntity, backupDatabase, restoreDatabase } from './commands.js';
import { validateEntityFile } from './validate.js';
import { SQLiteAdapter } from '../storage/sqlite.js';

const VERSION = '1.0.0';

export async function runCli(args: string[] = process.argv.slice(2)): Promise<void> {
  const command = args[0] || 'help';

  switch (command) {
    case 'init': {
      const targetDir = args[1] || '.';
      console.log(`🐂 Initializing new NANDI project in "${targetDir}"...`);
      scaffoldProject(targetDir);
      console.log('✅ Project scaffolded successfully! Run "nandi dev" to start development.');
      break;
    }

    case 'create-module': {
      const name = args[1];
      if (!name) {
        console.error('❌ Error: Module name is required. Usage: nandi create-module <name>');
        process.exit(1);
      }
      const dir = createModule(name);
      console.log(`✅ Module "${name}" created at: ${dir}`);
      break;
    }

    case 'create-entity': {
      const moduleName = args[1];
      const entityName = args[2];
      if (!moduleName || !entityName) {
        console.error('❌ Error: Both module and entity names are required. Usage: nandi create-entity <module> <entity>');
        process.exit(1);
      }
      const filePath = createEntity(moduleName, entityName);
      console.log(`✅ Entity "${entityName}" created at: ${filePath}`);
      break;
    }

    case 'validate': {
      const isJson = args.includes('--json');
      const targetPath = args.find(a => !a.startsWith('--') && a !== 'validate') || 'modules';
      const result = validateEntityFile(targetPath);
      if (isJson) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        if (result.valid) {
          console.log(`✅ Entity "${targetPath}" is valid.`);
        } else {
          console.error(`❌ Validation failed for "${targetPath}":`);
          for (const d of result.diagnostics) {
            console.error(`  [${d.code}] ${d.message} (${d.why})`);
          }
        }
      }
      if (!result.valid) process.exit(1);
      break;
    }

    case 'backup': {
      const outputPath = args[1] || './backups/backup.json';
      const db = new SQLiteAdapter('./data/app.db');
      console.log(`📦 Creating database backup to "${outputPath}"...`);
      const file = await backupDatabase(db, outputPath);
      console.log(`✅ Backup written to: ${file}`);
      db.close();
      break;
    }

    case 'restore': {
      const inputPath = args[1];
      if (!inputPath) {
        console.error('❌ Error: Backup file path required. Usage: nandi restore <path>');
        process.exit(1);
      }
      const db = new SQLiteAdapter('./data/app.db');
      console.log(`♻️  Restoring database from "${inputPath}"...`);
      const stats = await restoreDatabase(db, inputPath);
      console.log(`✅ Restored ${stats.tablesRestored} tables and ${stats.rowsRestored} rows.`);
      db.close();
      break;
    }

    case 'version':
    case '-v':
    case '--version': {
      console.log(`NANDI v${VERSION}`);
      break;
    }

    case 'help':
    default: {
      console.log(`
🐂 NANDI Framework CLI v${VERSION}
"Define. Drop. Play."

Usage:
  nandi <command> [arguments]

Commands:
  init [dir]                     Scaffold a new NANDI application
  create-module <name>           Generate a new Plug & Play module directory
  create-entity <mod> <entity>   Generate a new entity specification JSON
  validate <file> [--json]       Validate entity JSON against metamodel
  backup [output_file]           Dump database tables to a JSON snapshot
  restore <backup_file>          Restore database from a JSON snapshot
  version                        Print framework version
  help                           Show this help menu
`);
      break;
    }
  }
}

// Run CLI directly if invoked from command line
if (
  process.argv[1]?.endsWith('cli/index.ts') || 
  process.argv[1]?.endsWith('cli/index.js') || 
  process.argv[1]?.endsWith('bin/nandi.js') ||
  process.argv[1]?.endsWith('/nandi')
) {
  runCli().catch((err) => {
    console.error('❌ CLI execution error:', err.message);
    process.exit(1);
  });
}
