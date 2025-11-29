import { Command } from 'commander';
import ora from 'ora';
import chalk from 'chalk';
import { config, Bounty } from '../utils/config';
import { logger } from '../utils/logger';
import { issues } from '../github/issues';

/**
 * Create command - Creates GitHub issues from the last scan results
 * 
 * Usage: bounty create
 *        bounty create --select 1,2,3
 *        bounty create -s 1
 * 
 * This command:
 * 1. Reads the last scan results
 * 2. Creates a GitHub issue for each bounty (or selected ones)
 * 3. Saves the mapping of bounty ID to issue number
 */
export const createCommand = (program: Command) => {
  program
    .command('create')
    .description('Create GitHub issues from the last scan results')
    .option('-a, --all', 'Create all bounties without confirmation')
    .option('-s, --select <numbers>', 'Select specific bounties by number (e.g., 1,2,3 or 1)')
    .action(async (options) => {
      logger.title('Create GitHub Issues');

      // Check if repo is initialized
      const repo = config.getRepo();
      if (!repo) {
        logger.error('No repository configured. Run "bounty init <repo-url>" first.');
        process.exit(1);
      }

      // Check GitHub token
      if (!config.hasGithubToken()) {
        logger.error('GitHub token not configured. Please add GITHUB_TOKEN to your .env file.');
        process.exit(1);
      }

      // Get last scan results
      const lastScan = config.getLastScan();
      if (!lastScan || lastScan.length === 0) {
        logger.error('No scan results found. Run "bounty scan" first to generate bounties.');
        process.exit(1);
      }

      // Filter bounties if --select is used
      let bountiesToCreate = lastScan;
      
      if (options.select) {
        const selectedNumbers = options.select.split(',').map((n: string) => parseInt(n.trim(), 10));
        const invalidNumbers = selectedNumbers.filter((n: number) => isNaN(n) || n < 1 || n > lastScan.length);
        
        if (invalidNumbers.length > 0) {
          logger.error(`Invalid bounty number(s): ${invalidNumbers.join(', ')}. Valid range: 1-${lastScan.length}`);
          process.exit(1);
        }
        
        bountiesToCreate = selectedNumbers.map((n: number) => lastScan[n - 1]);
        console.log(chalk.white(`\nSelected ${chalk.cyan(bountiesToCreate.length)} bounty(ies) to create:\n`));
        bountiesToCreate.forEach((b, i) => {
          console.log(chalk.cyan(`  ${selectedNumbers[i]}. ${b.title}`));
        });
        console.log('');
      } else {
        console.log(chalk.white(`\nFound ${chalk.cyan(lastScan.length)} bounties from last scan.\n`));
        console.log(chalk.gray('Tip: Use --select 1,2,3 to create specific bounties only\n'));
      }

      const spinner = ora('Creating GitHub issues...').start();
      const createdBounties: Bounty[] = [];
      const errors: string[] = [];

      try {
        for (let i = 0; i < bountiesToCreate.length; i++) {
          const bounty = bountiesToCreate[i];
          spinner.text = `Creating issue ${i + 1}/${bountiesToCreate.length}: ${bounty.title}`;

          try {
            // Create the GitHub issue
            const issueBody = issues.formatBountyBody(
              bounty.description,
              bounty.difficulty,
              bounty.estimatedTime,
              bounty.id
            );

            const createdIssue = await issues.create(repo.owner, repo.repo, {
              title: `[Bounty] ${bounty.title}`,
              body: issueBody,
              labels: ['bounty', `difficulty:${bounty.difficulty}`]
            });

            // Update bounty with issue number
            const updatedBounty: Bounty = {
              ...bounty,
              issue: createdIssue.number
            };

            // Save bounty to storage
            config.saveBounty(updatedBounty);
            createdBounties.push(updatedBounty);

            // Small delay to avoid rate limiting
            await new Promise(resolve => setTimeout(resolve, 500));

          } catch (error: any) {
            errors.push(`Failed to create issue for "${bounty.title}": ${error.message}`);
          }
        }

        if (createdBounties.length > 0) {
          spinner.succeed(`Created ${createdBounties.length} GitHub issues`);
        } else {
          spinner.fail('No issues were created');
        }

        console.log('\n');

        // Display created issues
        if (createdBounties.length > 0) {
          logger.subtitle('Created Issues');

          createdBounties.forEach((bounty, index) => {
            const issueUrl = `https://github.com/${repo.owner}/${repo.repo}/issues/${bounty.issue}`;
            console.log(
              chalk.green('✓ ') +
              chalk.white(`#${bounty.issue}`) +
              chalk.gray(' - ') +
              chalk.white(bounty.title)
            );
            console.log(chalk.gray(`  ${issueUrl}`));
          });

          console.log('\n');
          logger.divider();
          console.log('\n');
        }

        // Display errors
        if (errors.length > 0) {
          logger.subtitle('Errors');
          errors.forEach(error => {
            logger.error(error);
          });
          console.log('\n');
        }

        // Next steps
        logger.subtitle('Next Steps');
        console.log(chalk.gray('  Run ') + chalk.cyan('bounty list') + chalk.gray(' to view all bounties'));
        console.log(chalk.gray('  When a PR is submitted, run ') + chalk.cyan('bounty verify-pr <pr-url>') + chalk.gray(' to verify'));
        console.log('\n');

      } catch (error: any) {
        spinner.fail('Failed to create issues');
        logger.error(error.message || 'Unknown error occurred');
        process.exit(1);
      }
    });
};
