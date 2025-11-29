import { Command } from 'commander';
import ora from 'ora';
import chalk from 'chalk';
import * as readline from 'readline';
import { config } from '../utils/config';
import { logger } from '../utils/logger';
import { pr } from '../github/pr';
import { mintBountyNFT, getWalletInfo } from '../solana/mintNFT';

/**
 * Merge command - Merges a verified PR and mints NFT reward
 * 
 * This is the single command repo owners use after verifying a PR:
 * 1. Merges the PR on GitHub
 * 2. Extracts contributor's wallet from PR
 * 3. Mints NFT reward automatically
 * 
 * Usage: bounty merge <pr-url>
 */

const askQuestion = (question: string): Promise<string> => {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
};

const confirm = async (message: string): Promise<boolean> => {
  const answer = await askQuestion(`${message} (y/n): `);
  return answer.toLowerCase() === 'y' || answer.toLowerCase() === 'yes';
};

export const mergeCommand = (program: Command) => {
  program
    .command('merge <pr-url>')
    .description('Merge a verified PR and mint NFT reward in one step')
    .option('-m, --method <method>', 'Merge method: merge, squash, rebase', 'squash')
    .option('--no-reward', 'Skip NFT minting after merge')
    .option('-w, --wallet <address>', 'Manual wallet override')
    .action(async (prUrl: string, options) => {
      logger.title('Merge PR & Reward');

      // Check if repo is initialized
      const repo = config.getRepo();
      if (!repo) {
        logger.error('No repository configured. Run "bounty init <repo-url>" first.');
        process.exit(1);
      }

      // Parse PR URL
      const parsed = pr.parsePRUrl(prUrl);
      if (!parsed) {
        logger.error('Invalid PR URL format');
        logger.info('Expected: https://github.com/owner/repo/pull/123');
        process.exit(1);
      }

      const { owner, repo: repoName, prNumber } = parsed;
      const spinner = ora('Fetching PR details...').start();

      try {
        // Get PR details
        const prData = await pr.get(owner, repoName, prNumber);
        spinner.succeed(`PR #${prNumber}: ${prData.title}`);
        
        console.log('\n');
        console.log(chalk.bold('PR Details:'));
        console.log(chalk.white('  Author:  ') + chalk.cyan(`@${prData.user.login}`));
        console.log(chalk.white('  Branch:  ') + chalk.gray(`${prData.head.ref} → ${prData.base.ref}`));
        console.log(chalk.white('  State:   ') + (prData.state === 'open' ? chalk.green('Open') : chalk.red('Closed')));
        console.log(chalk.white('  Merged:  ') + (prData.merged ? chalk.green('Yes') : chalk.yellow('No')));
        console.log('\n');

        // Check if already merged
        if (prData.merged) {
          logger.warning('This PR is already merged!');
          
          if (options.reward !== false) {
            const mintAnyway = await confirm('Do you want to mint an NFT reward anyway?');
            if (mintAnyway) {
              await mintReward(owner, repoName, prNumber, prData.user.login, options.wallet);
            }
          }
          return;
        }

        // Check if PR is open
        if (prData.state !== 'open') {
          logger.error('This PR is closed and cannot be merged');
          process.exit(1);
        }

        // Check if mergeable
        if (prData.mergeable === false) {
          logger.error('This PR has merge conflicts and cannot be merged');
          logger.info('Please resolve conflicts on GitHub first');
          process.exit(1);
        }

        // Find linked bounty
        const linkedIssues = pr.extractLinkedIssues(prData.body || '');
        const bounties = config.getBounties();
        let linkedBounty: any = null;

        for (const issueNum of linkedIssues) {
          const bounty = Object.values(bounties).find((b: any) => b.issueNumber === issueNum);
          if (bounty) {
            linkedBounty = bounty;
            break;
          }
        }

        if (linkedBounty) {
          console.log(chalk.bold('Linked Bounty:'));
          console.log(chalk.white('  Title: ') + chalk.cyan(linkedBounty.title));
          console.log(chalk.white('  Issue: ') + chalk.cyan(`#${linkedBounty.issueNumber}`));
          console.log('\n');
        }

        // Confirm merge
        console.log(chalk.yellow('⚠️  This will merge the PR to ') + chalk.bold(prData.base.ref));
        const shouldMerge = await confirm('Proceed with merge?');

        if (!shouldMerge) {
          logger.info('Merge cancelled');
          process.exit(0);
        }

        // Merge the PR
        spinner.start(`Merging PR #${prNumber} (${options.method})...`);
        
        try {
          const mergeResult = await pr.merge(owner, repoName, prNumber, {
            commitTitle: `Merge PR #${prNumber}: ${prData.title}`,
            commitMessage: linkedBounty ? `Completes bounty: ${linkedBounty.title}` : undefined,
            mergeMethod: options.method
          });

          spinner.succeed(`PR #${prNumber} merged successfully!`);
          console.log(chalk.gray(`  Commit SHA: ${mergeResult.sha.slice(0, 7)}`));
          console.log('\n');

          // Update bounty status
          if (linkedBounty) {
            linkedBounty.status = 'completed';
            linkedBounty.completedBy = prData.user.login;
            linkedBounty.completedAt = new Date().toISOString();
            linkedBounty.prNumber = prNumber;
            config.saveBounty(linkedBounty);
          }

          // Mint NFT reward
          if (options.reward !== false) {
            console.log(chalk.bold.green('🎖️  Minting NFT Reward...\n'));
            await mintReward(owner, repoName, prNumber, prData.user.login, options.wallet, linkedBounty);
          }

        } catch (mergeError: any) {
          spinner.fail('Failed to merge PR');
          
          if (mergeError.response?.status === 405) {
            logger.error('PR cannot be merged - check for conflicts or required reviews');
          } else if (mergeError.response?.status === 403) {
            logger.error('Permission denied - make sure your token has write access');
          } else {
            logger.error(mergeError.response?.data?.message || mergeError.message);
          }
          process.exit(1);
        }

      } catch (error: any) {
        spinner.fail('Failed to fetch PR');
        logger.error(error.response?.data?.message || error.message);
        process.exit(1);
      }
    });
};

async function mintReward(
  owner: string, 
  repoName: string, 
  prNumber: number, 
  username: string,
  manualWallet?: string,
  bounty?: any
) {
  const spinner = ora('Preparing NFT reward...').start();

  try {
    // Get wallet info
    const walletInfo = await getWalletInfo();
    spinner.succeed(`Minting wallet ready`);
    console.log(chalk.gray(`  Network: ${walletInfo.network} (test network - free!)`));
    console.log('\n');

    // Try to extract wallet from PR
    let recipientWallet: string | undefined = manualWallet;

    if (!recipientWallet) {
      spinner.start('Extracting wallet from PR...');
      const extractedWallet = await pr.extractWalletAddress(owner, repoName, prNumber);
      
      if (extractedWallet) {
        recipientWallet = extractedWallet;
        spinner.succeed(`Found wallet: ${recipientWallet.slice(0, 8)}...${recipientWallet.slice(-8)}`);
      } else {
        spinner.warn('No wallet found in PR');
        console.log('\n');
        console.log(chalk.yellow('The contributor did not include a Solana wallet in their PR.'));
        console.log(chalk.gray('They should add: ') + chalk.cyan('Wallet: <address>') + chalk.gray(' to their PR description.'));
        console.log('\n');
        
        const rl = readline.createInterface({
          input: process.stdin,
          output: process.stdout
        });
        
        const manualInput = await new Promise<string>((resolve) => {
          rl.question(chalk.white('Enter wallet manually (or press Enter to skip): '), (answer) => {
            rl.close();
            resolve(answer.trim());
          });
        });

        if (!manualInput) {
          console.log(chalk.gray('\nNFT minting skipped. Run "bounty reward ' + username + '" later when wallet is available.'));
          return;
        }
        recipientWallet = manualInput;
      }
    }

    // Validate wallet
    if (recipientWallet.length < 32 || recipientWallet.length > 44) {
      console.log(chalk.red('Invalid wallet address format'));
      return;
    }

    // Mint NFT
    spinner.start('Minting NFT on Solana Devnet...');

    const mintResult = await mintBountyNFT(recipientWallet, {
      name: `BountyChain: ${bounty?.title || `PR #${prNumber}`}`,
      symbol: 'BOUNTY',
      description: bounty?.description || 'Contribution reward for completing a bounty',
      repoName: `${owner}/${repoName}`,
      bountyTitle: bounty?.title || `PR #${prNumber}`,
      prNumber: prNumber,
      completedBy: username,
      completedAt: new Date().toISOString()
    });

    spinner.succeed('NFT minted successfully!');
    console.log('\n');
    console.log(chalk.bold.green('🏆 Reward Sent!'));
    console.log(chalk.white('  Recipient: ') + chalk.cyan(`@${username}`));
    console.log(chalk.white('  Wallet:    ') + chalk.gray(recipientWallet.slice(0, 12) + '...' + recipientWallet.slice(-8)));
    console.log(chalk.white('  NFT Mint:  ') + chalk.cyan(mintResult.mintAddress));
    console.log('\n');
    console.log(chalk.gray('  View on Solana Explorer:'));
    console.log(chalk.cyan(`  https://explorer.solana.com/address/${mintResult.mintAddress}?cluster=devnet`));
    console.log('\n');

    // Update bounty with NFT info
    if (bounty) {
      bounty.nftMint = mintResult.mintAddress;
      bounty.rewardedAt = new Date().toISOString();
      config.saveBounty(bounty);
    }

  } catch (error: any) {
    spinner.fail('Failed to mint NFT');
    console.log(chalk.red(error.message));
    console.log(chalk.gray('\nYou can try again later with: bounty reward ' + username));
  }
}
