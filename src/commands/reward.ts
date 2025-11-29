import { Command } from 'commander';
import ora from 'ora';
import chalk from 'chalk';
import * as readline from 'readline';
import { config } from '../utils/config';
import { logger } from '../utils/logger';
import { mintBountyNFT, generateQRText, getWalletInfo } from '../solana/mintNFT';
import { pr } from '../github/pr';

/**
 * Reward command - Mints an NFT reward on Solana Devnet
 * 
 * The contributor adds their Solana wallet address in the PR description like:
 *   Wallet: 7xKXabc123...
 *   or
 *   Solana: 7xKXabc123...
 * 
 * The CLI auto-extracts the wallet from the PR and mints the NFT.
 * 
 * Usage: bounty reward <github-username>
 *        bounty reward <github-username> --wallet <solana-address>  (manual override)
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

export const rewardCommand = (program: Command) => {
  program
    .command('reward <github-username>')
    .description('Mint an NFT reward for a completed bounty (auto-extracts wallet from PR)')
    .option('-w, --wallet <address>', 'Manual override: Solana wallet address')
    .option('-b, --bounty <id>', 'Specific bounty ID to reward')
    .option('-f, --force', 'Force mint NFT (skip bounty check - for testing)')
    .action(async (githubUsername: string, options) => {
      logger.title('Mint NFT Reward');

      // Check if repo is initialized
      const repo = config.getRepo();
      if (!repo) {
        logger.error('No repository configured. Run "bounty init <repo-url>" first.');
        process.exit(1);
      }

      // Get wallet info
      const spinner = ora('Checking Solana wallet...').start();

      try {
        const walletInfo = await getWalletInfo();
        spinner.succeed(`Minting wallet ready: ${walletInfo.address.slice(0, 8)}...${walletInfo.address.slice(-8)}`);
        console.log(chalk.gray(`  Network: ${walletInfo.network} (test network - free!)`));
        console.log(chalk.gray(`  Balance: ${walletInfo.balance.toFixed(4)} SOL`));
        console.log('\n');
      } catch (error: any) {
        spinner.fail('Failed to initialize wallet');
        logger.error(error.message);
        process.exit(1);
      }

      // Find completed bounty for the user
      const bounties = config.getBounties();
      let targetBounty: any = null;

      // Force mode - create a fake bounty for testing NFT minting
      if (options.force) {
        logger.warning('Force mode - skipping bounty check (testing only)');
        targetBounty = {
          id: `test-${Date.now()}`,
          title: `Test Reward for @${githubUsername}`,
          description: 'Force-minted NFT for testing',
          status: 'completed',
          completedBy: githubUsername,
          completedAt: new Date().toISOString()
        };
      } else if (options.bounty) {
        // Specific bounty requested
        targetBounty = bounties[options.bounty];
        if (!targetBounty) {
          logger.error(`Bounty with ID "${options.bounty}" not found`);
          process.exit(1);
        }
      } else {
        // Find latest completed bounty by this user
        const userBounties = Object.values(bounties)
          .filter((b: any) => b.status === 'completed' && b.completedBy === githubUsername)
          .filter((b: any) => !b.nftMint) // Not yet rewarded
          .sort((a: any, b: any) => new Date(b.completedAt || 0).getTime() - new Date(a.completedAt || 0).getTime());

        if (userBounties.length === 0) {
          logger.error(`No unrewarded completed bounties found for @${githubUsername}`);
          logger.info('Make sure:');
          console.log(chalk.gray('  1. A bounty was completed by this user'));
          console.log(chalk.gray('  2. The bounty was verified with "bounty verify-pr"'));
          console.log(chalk.gray('  3. The bounty hasn\'t already been rewarded'));
          console.log(chalk.gray('\n  Or use --force flag to test NFT minting'));
          process.exit(1);
        }

        targetBounty = userBounties[0];
      }

      // Display bounty info
      console.log(chalk.bold('Bounty Details:'));
      console.log(chalk.white('  Title: ') + chalk.cyan(targetBounty.title));
      console.log(chalk.white('  ID:    ') + chalk.gray(targetBounty.id));
      if (targetBounty.prNumber) {
        console.log(chalk.white('  PR:    ') + chalk.cyan(`#${targetBounty.prNumber}`));
      }
      console.log('\n');

      // Get wallet address - try to extract from PR first
      let recipientWallet = options.wallet;

      if (!recipientWallet && targetBounty.prNumber) {
        // Try to extract wallet from PR description/comments
        spinner.start('Looking for wallet address in PR...');
        
        try {
          const [owner, repoName] = repo.url.replace('https://github.com/', '').split('/');
          recipientWallet = await pr.extractWalletAddress(owner, repoName, targetBounty.prNumber);
          
          if (recipientWallet) {
            spinner.succeed(`Found wallet in PR: ${recipientWallet.slice(0, 8)}...${recipientWallet.slice(-8)}`);
          } else {
            spinner.warn('No wallet address found in PR');
          }
        } catch (error) {
          spinner.warn('Could not check PR for wallet address');
        }
      }

      if (!recipientWallet) {
        // Wallet not found in PR, show instructions
        console.log('\n');
        console.log(chalk.bold.yellow('💎 Wallet Address Not Found in PR\n'));
        console.log(chalk.white('The contributor should add their wallet to the PR description:'));
        console.log(chalk.gray('  Example: ') + chalk.cyan('Wallet: 7xKXabc123...'));
        console.log(chalk.gray('  or: ') + chalk.cyan('Solana: 7xKXabc123...'));
        console.log('\n');
        console.log(chalk.gray('They can get a wallet at: ') + chalk.cyan('https://phantom.app'));
        console.log(chalk.gray('⚠️  Make sure it\'s set to ') + chalk.yellow('Devnet') + chalk.gray(' network!\n'));
        
        // Ask if repo owner wants to enter manually
        const manualEntry = await askQuestion(chalk.white('Enter wallet manually? (paste address or press Enter to cancel): '));
        
        if (!manualEntry) {
          logger.info('Ask the contributor to add their Solana wallet to the PR description.');
          logger.info('Then run this command again.');
          process.exit(0);
        }
        
        recipientWallet = manualEntry;
      }

      // Validate wallet address format (basic check)
      if (recipientWallet.length < 32 || recipientWallet.length > 44) {
        logger.error('Invalid Solana wallet address format');
        logger.info('Solana addresses are 32-44 characters long (base58 encoded)');
        process.exit(1);
      }

      console.log(chalk.green(`\n✓ Recipient wallet: ${recipientWallet}\n`));

      // Mint NFT
      spinner.start('Minting NFT reward...');
      spinner.color = 'yellow';

      try {
        const mintResult = await mintBountyNFT(recipientWallet, {
          name: `BountyChain: ${targetBounty.title.slice(0, 30)}`,
          symbol: 'BNTY',
          description: `NFT reward for completing bounty: ${targetBounty.title}`,
          repoName: `${repo.owner}/${repo.repo}`,
          bountyTitle: targetBounty.title,
          prNumber: targetBounty.prNumber || 0,
          completedBy: githubUsername,
          completedAt: targetBounty.completedAt || new Date().toISOString()
        });

        if (!mintResult.success) {
          throw new Error(mintResult.error || 'Minting failed');
        }

        spinner.succeed('NFT minted successfully!');

        console.log('\n');
        logger.subtitle('NFT Details');
        console.log(chalk.white('  Mint Address:    ') + chalk.cyan(mintResult.mintAddress));
        console.log(chalk.white('  Token Account:   ') + chalk.cyan(mintResult.tokenAccount));
        console.log(chalk.white('  Transaction:     ') + chalk.cyan(mintResult.signature?.slice(0, 20) + '...'));
        console.log(chalk.white('  Explorer:        ') + chalk.cyan(mintResult.explorerUrl));

        // Generate QR text
        const qrText = generateQRText(mintResult.mintAddress!);
        console.log('\n');
        logger.subtitle('QR Code for Phantom Wallet');
        console.log(chalk.gray('  Scan this address with Phantom to view your NFT:'));
        console.log(chalk.cyan(`\n  ${mintResult.mintAddress}\n`));
        
        // ASCII art representation of where QR would go
        console.log(chalk.gray('  ┌─────────────────────────┐'));
        console.log(chalk.gray('  │                         │'));
        console.log(chalk.gray('  │    [QR Code would be    │'));
        console.log(chalk.gray('  │     displayed here]     │'));
        console.log(chalk.gray('  │                         │'));
        console.log(chalk.gray('  │  ' + mintResult.mintAddress?.slice(0, 15) + '...  │'));
        console.log(chalk.gray('  │                         │'));
        console.log(chalk.gray('  └─────────────────────────┘'));

        // Update bounty with NFT info
        config.updateBounty(targetBounty.id, {
          nftMint: mintResult.mintAddress
        });

        console.log('\n');
        logger.divider();
        console.log('\n');
        logger.success(`NFT reward sent to @${githubUsername}!`);
        console.log('\n');

        logger.subtitle('How to Verify');
        console.log(chalk.gray('  1. Open Phantom wallet on your phone'));
        console.log(chalk.gray('  2. Go to NFTs/Collectibles tab'));
        console.log(chalk.gray('  3. Network should be set to Devnet'));
        console.log(chalk.gray('  4. The NFT should appear after a few moments'));
        console.log(chalk.gray('\n  Or visit the Solana Explorer link above'));
        console.log('\n');

      } catch (error: any) {
        spinner.fail('Failed to mint NFT');
        logger.error(error.message || 'Unknown error occurred');
        
        if (error.message?.includes('SOL') || error.message?.includes('airdrop')) {
          logger.info('Tips:');
          console.log(chalk.gray('  - Make sure you\'re on Devnet'));
          console.log(chalk.gray('  - The wallet needs some SOL for transaction fees'));
          console.log(chalk.gray('  - Try requesting an airdrop: solana airdrop 1'));
        }
        
        process.exit(1);
      }
    });
};
