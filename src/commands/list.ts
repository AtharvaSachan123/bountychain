import { Command } from 'commander';
import chalk from 'chalk';
import { config } from '../utils/config';
import { logger } from '../utils/logger';

/**
 * List command - Displays all bounties with their status
 * 
 * Usage: bounty list
 * 
 * This command:
 * 1. Reads bounties from storage
 * 2. Displays them in a formatted table
 */
export const listCommand = (program: Command) => {
  program
    .command('list')
    .description('List all bounties and their status')
    .option('-s, --status <status>', 'Filter by status (open, claimed, completed)')
    .action(async (options) => {
      logger.title('Bounty List');

      // Check if repo is initialized
      const repo = config.getRepo();
      if (!repo) {
        logger.error('No repository configured. Run "bounty init <repo-url>" first.');
        process.exit(1);
      }

      // Get all bounties
      const bounties = config.getBounties();
      const bountyList = Object.values(bounties);

      if (bountyList.length === 0) {
        logger.warning('No bounties found.');
        console.log('\n');
        logger.info('Run the following commands to create bounties:');
        console.log(chalk.gray('  1. ') + chalk.cyan('bounty scan') + chalk.gray(' - Generate bounty suggestions'));
        console.log(chalk.gray('  2. ') + chalk.cyan('bounty create') + chalk.gray(' - Create GitHub issues'));
        console.log('\n');
        return;
      }

      // Filter by status if specified
      let filteredBounties = bountyList;
      if (options.status) {
        filteredBounties = bountyList.filter(b => b.status === options.status);
      }

      console.log(chalk.white(`Repository: ${chalk.cyan(repo.owner + '/' + repo.repo)}\n`));

      // Group by status
      const openBounties = filteredBounties.filter(b => b.status === 'open');
      const claimedBounties = filteredBounties.filter(b => b.status === 'claimed');
      const completedBounties = filteredBounties.filter(b => b.status === 'completed');

      // Statistics
      console.log(chalk.bold('Statistics:'));
      console.log(
        chalk.green(`  Open: ${openBounties.length}`) +
        chalk.yellow(`  |  Claimed: ${claimedBounties.length}`) +
        chalk.blue(`  |  Completed: ${completedBounties.length}`) +
        chalk.white(`  |  Total: ${filteredBounties.length}`)
      );
      console.log('\n');

      // Display bounties
      logger.subtitle('Bounties');

      filteredBounties.forEach((bounty, index) => {
        const statusIcon = {
          open: chalk.green('○'),
          claimed: chalk.yellow('◐'),
          completed: chalk.blue('●')
        }[bounty.status];

        const statusText = {
          open: chalk.green('OPEN'),
          claimed: chalk.yellow('CLAIMED'),
          completed: chalk.blue('COMPLETED')
        }[bounty.status];

        const difficultyColor = {
          easy: chalk.green,
          medium: chalk.yellow,
          hard: chalk.red
        }[bounty.difficulty];

        console.log(`${statusIcon} ${chalk.bold.white(bounty.title)}`);
        console.log(chalk.gray(`  ID: ${bounty.id}`));
        
        if (bounty.issue) {
          const issueUrl = `https://github.com/${repo.owner}/${repo.repo}/issues/${bounty.issue}`;
          console.log(chalk.gray(`  Issue: `) + chalk.cyan(`#${bounty.issue}`) + chalk.gray(` (${issueUrl})`));
        }

        console.log(
          chalk.gray(`  Status: `) + statusText +
          chalk.gray(`  |  Difficulty: `) + difficultyColor(bounty.difficulty) +
          chalk.gray(`  |  Est: `) + chalk.white(bounty.estimatedTime)
        );

        if (bounty.status === 'completed') {
          if (bounty.completedBy) {
            console.log(chalk.gray(`  Completed by: `) + chalk.cyan(`@${bounty.completedBy}`));
          }
          if (bounty.prNumber) {
            console.log(chalk.gray(`  PR: `) + chalk.cyan(`#${bounty.prNumber}`));
          }
          if (bounty.nftMint) {
            console.log(chalk.gray(`  NFT Mint: `) + chalk.cyan(bounty.nftMint));
          }
        }

        console.log('');
      });

      logger.divider();
      console.log('\n');

      // Available actions
      logger.subtitle('Available Actions');
      console.log(chalk.gray('  • ') + chalk.cyan('bounty verify-pr <pr-url>') + chalk.gray(' - Verify a PR submission'));
      console.log(chalk.gray('  • ') + chalk.cyan('bounty reward <username>') + chalk.gray(' - Mint NFT reward for user'));
      console.log(chalk.gray('  • ') + chalk.cyan('bounty scan') + chalk.gray(' - Generate new bounty suggestions'));
      console.log('\n');
    });
};
