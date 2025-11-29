#!/usr/bin/env node

import { Command } from 'commander';
import chalk from 'chalk';
import { setupCommand } from './commands/setup';
import { initCommand } from './commands/init';
import { scanCommand } from './commands/scan';
import { createCommand } from './commands/create';
import { listCommand } from './commands/list';
import { verifyPRCommand } from './commands/verifyPR';
import { mergeCommand } from './commands/merge';
import { rewardCommand } from './commands/reward';

// ASCII Art Banner
const banner = `
${chalk.cyan('╔═══════════════════════════════════════════════════════════╗')}
${chalk.cyan('║')}  ${chalk.bold.white('🏆 BountyChain CLI')}                                       ${chalk.cyan('║')}
${chalk.cyan('║')}  ${chalk.gray('AI-Powered GitHub Bounties with Solana NFT Rewards')}       ${chalk.cyan('║')}
${chalk.cyan('╚═══════════════════════════════════════════════════════════╝')}
`;

const program = new Command();

program
  .name('bounty')
  .description('AI-powered GitHub bounty system with Solana NFT rewards')
  .version('1.0.0')
  .hook('preAction', () => {
    console.log(banner);
  });

// Register commands
setupCommand(program);  // First - for new users
initCommand(program);
scanCommand(program);
createCommand(program);
listCommand(program);
verifyPRCommand(program);
mergeCommand(program);  // Merge + reward in one step
rewardCommand(program); // Manual reward if needed

// Add help examples
program.addHelpText('after', `
${chalk.bold('Getting Started:')}
  ${chalk.cyan('$ bounty setup')}
    Interactive setup wizard for first-time users

${chalk.bold('Examples:')}
  ${chalk.cyan('$ bounty init https://github.com/user/repo')}
    Initialize BountyChain with a GitHub repository

  ${chalk.cyan('$ bounty scan')}
    Use AI to analyze the repo and generate bounty suggestions

  ${chalk.cyan('$ bounty create')}
    Create GitHub issues from scan results

  ${chalk.cyan('$ bounty list')}
    View all bounties and their status

  ${chalk.cyan('$ bounty verify-pr https://github.com/user/repo/pull/123')}
    Verify if a PR correctly solves a bounty

  ${chalk.cyan('$ bounty merge https://github.com/user/repo/pull/123')}
    Merge PR and mint NFT reward in one step

${chalk.bold('Workflow:')}
  1. ${chalk.cyan('bounty setup')}              → Configure GitHub token & AI
  2. ${chalk.cyan('bounty init <repo-url>')}    → Initialize repository
  3. ${chalk.cyan('bounty scan')}               → AI generates bounty ideas
  4. ${chalk.cyan('bounty create')}             → Create GitHub issues
  5. ${chalk.gray('(developer submits PR with wallet address)')}
  6. ${chalk.cyan('bounty verify-pr <url>')}    → AI verifies the solution
  7. ${chalk.cyan('bounty merge <url>')}        → Merge PR + mint NFT reward

${chalk.bold('First Time Setup:')}
  Run ${chalk.cyan('bounty setup')} to configure:
    • GitHub token (for creating issues & merging PRs)
    • Neurolink AI (for scanning & PR verification)

${chalk.bold('NFT Rewards:')}
  NFTs are minted on Solana ${chalk.green('Devnet')} (test network - ${chalk.green('FREE!')})
  Contributors add their wallet in PR: ${chalk.gray('Wallet: <address>')}

${chalk.gray('For more information, visit: https://github.com/juspay/neurolink')}
`);

// Parse arguments
program.parse(process.argv);

// Show help if no command provided
if (!process.argv.slice(2).length) {
  program.outputHelp();
}
