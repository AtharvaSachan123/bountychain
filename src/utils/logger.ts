import chalk from 'chalk';

export const logger = {
  info: (message: string) => {
    console.log(chalk.blue('ℹ'), message);
  },

  success: (message: string) => {
    console.log(chalk.green('✓'), message);
  },

  warning: (message: string) => {
    console.log(chalk.yellow('⚠'), message);
  },

  error: (message: string) => {
    console.log(chalk.red('✗'), message);
  },

  title: (message: string) => {
    console.log('\n' + chalk.bold.cyan('═'.repeat(50)));
    console.log(chalk.bold.cyan(`  ${message}`));
    console.log(chalk.bold.cyan('═'.repeat(50)) + '\n');
  },

  subtitle: (message: string) => {
    console.log(chalk.bold.white(`\n▸ ${message}\n`));
  },

  json: (data: any) => {
    console.log(chalk.gray(JSON.stringify(data, null, 2)));
  },

  table: (headers: string[], rows: string[][]) => {
    const colWidths = headers.map((h, i) => 
      Math.max(h.length, ...rows.map(r => (r[i] || '').length)) + 2
    );
    
    const separator = colWidths.map(w => '─'.repeat(w)).join('┼');
    const headerRow = headers.map((h, i) => h.padEnd(colWidths[i])).join('│');
    
    console.log(chalk.gray('┌' + separator.replace(/┼/g, '┬') + '┐'));
    console.log(chalk.bold('│' + headerRow + '│'));
    console.log(chalk.gray('├' + separator + '┤'));
    
    rows.forEach(row => {
      const rowStr = row.map((cell, i) => (cell || '').padEnd(colWidths[i])).join('│');
      console.log('│' + rowStr + '│');
    });
    
    console.log(chalk.gray('└' + separator.replace(/┼/g, '┴') + '┘'));
  },

  divider: () => {
    console.log(chalk.gray('─'.repeat(50)));
  }
};
