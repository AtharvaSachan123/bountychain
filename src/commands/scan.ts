import { Command } from 'commander';
import ora from 'ora';
import chalk from 'chalk';
import { config } from '../utils/config';
import { logger } from '../utils/logger';
import { pr } from '../github/pr';
import { scanRepoForBounties, convertToBounties } from '../ai/runAI';

/**
 * Scan command - Uses AI to analyze the repo and generate bounty suggestions
 * 
 * Usage: bounty scan
 * 
 * This command:
 * 1. Fetches the repository file structure
 * 2. Gets the README content
 * 3. Sends this to Neurolink AI for analysis
 * 4. Generates 5-10 bounty suggestions
 * 5. Stores results for later use with 'bounty create'
 */
export const scanCommand = (program: Command) => {
  program
    .command('scan')
    .description('Scan the repository with AI to generate bounty suggestions')
    .action(async () => {
      logger.title('AI Repository Scan');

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

      const spinner = ora('Fetching repository information...').start();

      try {
        // Get repository file tree
        spinner.text = 'Fetching file structure...';
        const tree = await pr.getRepoTree(repo.owner, repo.repo);
        const fileNames = tree
          .filter((item: any) => item.type === 'blob')
          .map((item: any) => item.path);
        
        spinner.succeed(`Found ${fileNames.length} files in repository`);

        // Get README
        spinner.start('Fetching README...');
        const readme = await pr.getReadme(repo.owner, repo.repo);
        spinner.succeed('README fetched');

        // Run AI analysis
        spinner.start('Running AI analysis (this may take a minute)...');
        spinner.color = 'magenta';

        const scanResult = await scanRepoForBounties(
          repo.owner,
          repo.repo,
          fileNames,
          readme
        );

        spinner.succeed('AI analysis complete');

        // Convert to bounty objects
        const bounties = convertToBounties(scanResult);

        // Save to config for later use
        config.saveLastScan(bounties);

        console.log('\n');
        logger.success(`Generated ${bounties.length} bounty suggestions!`);
        console.log('\n');

        // Display bounties
        logger.subtitle('Bounty Suggestions');

        bounties.forEach((bounty, index) => {
          const difficultyColor = {
            easy: chalk.green,
            medium: chalk.yellow,
            hard: chalk.red
          }[bounty.difficulty];

          console.log(chalk.bold.white(`\n${index + 1}. ${bounty.title}`));
          console.log(chalk.gray('   ' + bounty.description.substring(0, 100) + '...'));
          console.log(
            chalk.white('   Difficulty: ') + difficultyColor(bounty.difficulty) +
            chalk.white('  |  Est. Time: ') + chalk.cyan(bounty.estimatedTime)
          );
        });

        console.log('\n');
        logger.divider();
        console.log('\n');
        logger.subtitle('Next Steps');
        console.log(chalk.gray('  Run ') + chalk.cyan('bounty create') + chalk.gray(' to create GitHub issues for these bounties'));
        console.log(chalk.gray('  Run ') + chalk.cyan('bounty scan') + chalk.gray(' again to generate new suggestions'));
        console.log('\n');

      } catch (error: any) {
        spinner.fail('Scan failed');
        logger.error(error.message || 'Unknown error occurred');
        
        if (error.message?.includes('AI')) {
          logger.info('Make sure Neurolink is running, or check your API configuration.');
        }
        
        process.exit(1);
      }
    });
};
