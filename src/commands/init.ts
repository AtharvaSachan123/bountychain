import { Command } from 'commander';
import ora from 'ora';
import chalk from 'chalk';
import { config } from '../utils/config';
import { logger } from '../utils/logger';
import { pr } from '../github/pr';

/**
 * Initialize command - Sets up the repository configuration
 * 
 * Usage: bounty init <repo-url>
 * 
 * Example: bounty init https://github.com/vercel/next.js
 */
export const initCommand = (program: Command) => {
  program
    .command('init <repo-url>')
    .description('Initialize BountyChain with a GitHub repository')
    .action(async (repoUrl: string) => {
      logger.title('BountyChain Initialization');

      const spinner = ora('Parsing repository URL...').start();

      try {
        // Parse the GitHub URL
        const repoConfig = config.parseGitHubUrl(repoUrl);
        
        if (!repoConfig) {
          spinner.fail('Invalid GitHub repository URL');
          logger.error('Please provide a valid GitHub URL, e.g., https://github.com/owner/repo');
          process.exit(1);
        }

        spinner.text = `Validating repository: ${repoConfig.owner}/${repoConfig.repo}`;

        // Check if GitHub token is configured
        if (!config.hasGithubToken()) {
          spinner.warn('GitHub token not configured');
          console.log('\n');
          logger.warning('No GitHub token found in .env file');
          logger.info('To use BountyChain, please:');
          console.log(chalk.gray('  1. Create a GitHub Personal Access Token (PAT) at:'));
          console.log(chalk.cyan('     https://github.com/settings/tokens'));
          console.log(chalk.gray('  2. Copy .env.example to .env'));
          console.log(chalk.gray('  3. Add your token: GITHUB_TOKEN=your_token_here'));
          console.log('\n');
          
          // Still save the repo config
          config.setRepo(repoConfig);
          logger.info('Repository configuration saved. Please configure your GitHub token to continue.');
          return;
        }

        // Verify repository exists and is accessible
        const isValid = await pr.verifyRepo(repoConfig.owner, repoConfig.repo);
        
        if (!isValid) {
          spinner.fail('Repository not found or not accessible');
          logger.error('Make sure:');
          console.log(chalk.gray('  - The repository exists'));
          console.log(chalk.gray('  - Your GitHub token has access to this repository'));
          console.log(chalk.gray('  - The repository URL is correct'));
          process.exit(1);
        }

        // Save configuration
        config.setRepo(repoConfig);

        spinner.succeed('Repository validated and configured');

        console.log('\n');
        logger.success('BountyChain initialized successfully!');
        console.log('\n');
        
        logger.subtitle('Repository Details');
        console.log(chalk.white('  Owner:      ') + chalk.cyan(repoConfig.owner));
        console.log(chalk.white('  Repository: ') + chalk.cyan(repoConfig.repo));
        console.log(chalk.white('  URL:        ') + chalk.cyan(repoConfig.url));
        
        console.log('\n');
        logger.subtitle('Next Steps');
        console.log(chalk.gray('  1. Run ') + chalk.cyan('bounty scan') + chalk.gray(' to analyze the repo and generate bounties'));
        console.log(chalk.gray('  2. Run ') + chalk.cyan('bounty create') + chalk.gray(' to create GitHub issues for the bounties'));
        console.log(chalk.gray('  3. Run ') + chalk.cyan('bounty list') + chalk.gray(' to view all bounties'));
        console.log('\n');

      } catch (error: any) {
        spinner.fail('Initialization failed');
        logger.error(error.message || 'Unknown error occurred');
        process.exit(1);
      }
    });
};
