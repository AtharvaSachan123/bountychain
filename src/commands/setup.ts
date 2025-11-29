import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import * as fs from 'fs';
import * as path from 'path';
import * as readline from 'readline';
import { logger } from '../utils/logger';

/**
 * Setup command - Interactive setup wizard for BountyChain
 * 
 * Usage: bounty setup
 * 
 * This guides users through:
 * 1. GitHub token configuration
 * 2. Neurolink AI setup
 * 3. Solana wallet configuration (optional)
 */

const askQuestion = (rl: readline.Interface, question: string): Promise<string> => {
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      resolve(answer.trim());
    });
  });
};

export const setupCommand = (program: Command) => {
  program
    .command('setup')
    .description('Interactive setup wizard for BountyChain')
    .action(async () => {
      logger.title('BountyChain Setup Wizard');

      const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout
      });

      console.log(chalk.gray('This wizard will help you configure BountyChain.\n'));

      const envPath = path.join(process.cwd(), '.env');
      let envContent = '';

      // Check if .env exists
      if (fs.existsSync(envPath)) {
        envContent = fs.readFileSync(envPath, 'utf-8');
        console.log(chalk.yellow('⚠ Existing .env file found. Values will be updated.\n'));
      }

      // Step 1: GitHub Token
      console.log(chalk.bold.cyan('\n📦 Step 1: GitHub Configuration\n'));
      console.log(chalk.gray('You need a GitHub Personal Access Token (PAT) to:'));
      console.log(chalk.gray('  • Create issues on repositories'));
      console.log(chalk.gray('  • Read repository contents'));
      console.log(chalk.gray('  • Verify pull requests\n'));
      console.log(chalk.gray('Create one at: ') + chalk.cyan('https://github.com/settings/tokens'));
      console.log(chalk.gray('Required scopes: ') + chalk.white('repo') + '\n');

      const githubToken = await askQuestion(rl, chalk.white('Enter your GitHub Token (ghp_...): '));
      
      if (githubToken) {
        if (envContent.includes('GITHUB_TOKEN=')) {
          envContent = envContent.replace(/GITHUB_TOKEN=.*/g, `GITHUB_TOKEN=${githubToken}`);
        } else {
          envContent += `\n# GitHub Personal Access Token\nGITHUB_TOKEN=${githubToken}\n`;
        }
        console.log(chalk.green('✓ GitHub token saved\n'));
      } else {
        console.log(chalk.yellow('⚠ Skipped - you can add it later to .env\n'));
      }

      // Step 2: Neurolink AI
      console.log(chalk.bold.cyan('\n🤖 Step 2: AI Configuration (Neurolink)\n'));
      console.log(chalk.gray('BountyChain uses Neurolink for AI-powered scanning.'));
      console.log(chalk.gray('Neurolink supports 12+ AI providers including:\n'));
      console.log(chalk.white('  • OpenAI (GPT-4)'));
      console.log(chalk.white('  • Anthropic (Claude)'));
      console.log(chalk.white('  • Google AI Studio (Gemini) - ') + chalk.green('Free tier!'));
      console.log(chalk.white('  • Ollama (Local) - ') + chalk.green('Free!'));
      console.log(chalk.white('  • And more...\n'));

      const setupNeurolink = await askQuestion(rl, chalk.white('Run Neurolink setup now? (y/n): '));
      
      if (setupNeurolink.toLowerCase() === 'y') {
        console.log(chalk.cyan('\nLaunching Neurolink setup wizard...\n'));
        console.log(chalk.gray('Run this command in a new terminal:'));
        console.log(chalk.cyan('\n  pnpm dlx @juspay/neurolink setup\n'));
        console.log(chalk.gray('Press Enter when done...'));
        await askQuestion(rl, '');
      }

      // Step 3: Solana Configuration
      console.log(chalk.bold.cyan('\n💎 Step 3: Solana Configuration (NFT Rewards)\n'));
      console.log(chalk.gray('BountyChain mints NFTs on Solana Devnet as rewards.'));
      console.log(chalk.gray('Devnet is a test network - NFTs are free to mint!\n'));

      // Network selection
      if (!envContent.includes('SOLANA_NETWORK=')) {
        envContent += `\n# Solana Configuration\nSOLANA_NETWORK=devnet\n`;
      }
      console.log(chalk.green('✓ Network set to: devnet\n'));

      // Wallet info
      console.log(chalk.gray('To receive NFT rewards, contributors need a Solana wallet.'));
      console.log(chalk.gray('Recommended wallets:\n'));
      console.log(chalk.white('  • Phantom - ') + chalk.cyan('https://phantom.app'));
      console.log(chalk.white('  • Solflare - ') + chalk.cyan('https://solflare.com'));
      console.log(chalk.gray('\nMake sure to switch wallet to ') + chalk.yellow('Devnet') + chalk.gray(' in settings.\n'));

      // Save .env
      fs.writeFileSync(envPath, envContent.trim() + '\n');

      // Summary
      console.log(chalk.bold.cyan('\n═══════════════════════════════════════════════'));
      console.log(chalk.bold.white('  ✓ Setup Complete!'));
      console.log(chalk.bold.cyan('═══════════════════════════════════════════════\n'));

      console.log(chalk.bold('Available Commands:\n'));
      console.log(chalk.cyan('  bounty init <repo-url>') + chalk.gray('  - Initialize a repository'));
      console.log(chalk.cyan('  bounty scan') + chalk.gray('              - AI-scan for bounty ideas'));
      console.log(chalk.cyan('  bounty create') + chalk.gray('            - Create GitHub issues'));
      console.log(chalk.cyan('  bounty list') + chalk.gray('              - List all bounties'));
      console.log(chalk.cyan('  bounty verify-pr <url>') + chalk.gray('   - Verify a PR solution'));
      console.log(chalk.cyan('  bounty reward <user>') + chalk.gray('     - Mint NFT reward'));

      console.log(chalk.bold('\n🚀 Quick Start:\n'));
      console.log(chalk.gray('  1. ') + chalk.white('bounty init https://github.com/user/repo'));
      console.log(chalk.gray('  2. ') + chalk.white('bounty scan'));
      console.log(chalk.gray('  3. ') + chalk.white('bounty create --select 1'));
      console.log('');

      rl.close();
    });
};
