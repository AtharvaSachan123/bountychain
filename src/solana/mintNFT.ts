import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  sendAndConfirmTransaction,
  clusterApiUrl,
  LAMPORTS_PER_SOL,
  SystemProgram
} from '@solana/web3.js';
import {
  createMint,
  getOrCreateAssociatedTokenAccount,
  mintTo,
  TOKEN_PROGRAM_ID,
  createSetAuthorityInstruction,
  AuthorityType
} from '@solana/spl-token';
import {
  createCreateMetadataAccountV3Instruction,
  PROGRAM_ID as TOKEN_METADATA_PROGRAM_ID
} from '@metaplex-foundation/mpl-token-metadata';
import { config } from '../utils/config';
import { logger } from '../utils/logger';

/**
 * Solana NFT Minting Module
 * 
 * This module handles NFT minting on Solana Devnet for bounty rewards.
 * Uses SPL Token + Metaplex Token Metadata for proper NFT standard.
 */

export interface NFTMetadata {
  name: string;
  symbol: string;
  description: string;
  repoName: string;
  bountyTitle: string;
  prNumber: number;
  completedBy: string;
  completedAt: string;
}

export interface MintResult {
  success: boolean;
  mintAddress?: string;
  tokenAccount?: string;
  signature?: string;
  explorerUrl?: string;
  error?: string;
}

/**
 * Get or create a wallet for minting
 */
const getWallet = (): Keypair => {
  if (config.solanaPrivateKey) {
    try {
      // Decode base58 private key
      const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
      const ALPHABET_MAP: { [key: string]: number } = {};
      for (let i = 0; i < ALPHABET.length; i++) {
        ALPHABET_MAP[ALPHABET[i]] = i;
      }
      
      const str = config.solanaPrivateKey;
      let bytes = [0];
      for (let i = 0; i < str.length; i++) {
        const value = ALPHABET_MAP[str[i]];
        if (value === undefined) throw new Error('Invalid base58');
        for (let j = 0; j < bytes.length; j++) bytes[j] *= 58;
        bytes[0] += value;
        let carry = 0;
        for (let j = 0; j < bytes.length; j++) {
          bytes[j] += carry;
          carry = Math.floor(bytes[j] / 256);
          bytes[j] %= 256;
        }
        while (carry) {
          bytes.push(carry % 256);
          carry = Math.floor(carry / 256);
        }
      }
      for (let i = 0; i < str.length && str[i] === '1'; i++) bytes.push(0);
      
      const secretKey = new Uint8Array(bytes.reverse());
      return Keypair.fromSecretKey(secretKey);
    } catch (error) {
      logger.warning('Invalid private key in .env, generating temporary wallet');
    }
  }
  
  // Generate a new temporary wallet
  return Keypair.generate();
};

/**
 * Get Solana connection
 */
const getConnection = (): Connection => {
  const network = config.solanaNetwork === 'mainnet' ? 'mainnet-beta' : 'devnet';
  return new Connection(clusterApiUrl(network), 'confirmed');
};

/**
 * Request airdrop for testing on devnet
 */
export const requestAirdrop = async (publicKey: PublicKey, amount: number = 1): Promise<boolean> => {
  try {
    const connection = getConnection();
    const signature = await connection.requestAirdrop(
      publicKey,
      amount * LAMPORTS_PER_SOL
    );
    await connection.confirmTransaction(signature);
    return true;
  } catch (error) {
    logger.warning('Airdrop failed - you may need to fund the wallet manually');
    return false;
  }
};

/**
 * Create NFT metadata JSON
 */
const createMetadataJson = (metadata: NFTMetadata): string => {
  return JSON.stringify({
    name: metadata.name,
    symbol: metadata.symbol,
    description: metadata.description,
    image: 'https://arweave.net/bountychain-nft-placeholder', // Placeholder
    attributes: [
      { trait_type: 'Repository', value: metadata.repoName },
      { trait_type: 'Bounty', value: metadata.bountyTitle },
      { trait_type: 'PR Number', value: metadata.prNumber.toString() },
      { trait_type: 'Completed By', value: metadata.completedBy },
      { trait_type: 'Completed At', value: metadata.completedAt }
    ],
    properties: {
      category: 'image',
      creators: [{ address: '', share: 100 }]
    }
  }, null, 2);
};

/**
 * Mint an NFT reward for completing a bounty
 * Uses Metaplex Token Metadata standard so it shows in wallets
 */
export const mintBountyNFT = async (
  recipientAddress: string,
  metadata: NFTMetadata
): Promise<MintResult> => {
  try {
    const connection = getConnection();
    const payer = getWallet();

    logger.info(`Using wallet: ${payer.publicKey.toBase58()}`);

    // Check balance
    let balance = await connection.getBalance(payer.publicKey);
    logger.info(`Wallet balance: ${balance / LAMPORTS_PER_SOL} SOL`);

    // Request airdrop if needed (devnet only)
    if (balance < 0.05 * LAMPORTS_PER_SOL && config.solanaNetwork === 'devnet') {
      logger.info('Requesting airdrop...');
      const airdropSuccess = await requestAirdrop(payer.publicKey, 2);
      if (!airdropSuccess) {
        return {
          success: false,
          error: 'Failed to get SOL from airdrop. Please try again in a minute.'
        };
      }
      // Wait for airdrop to confirm
      await new Promise(resolve => setTimeout(resolve, 3000));
      balance = await connection.getBalance(payer.publicKey);
      logger.info(`New balance: ${balance / LAMPORTS_PER_SOL} SOL`);
    }

    // Parse recipient address
    let recipientPubkey: PublicKey;
    try {
      recipientPubkey = new PublicKey(recipientAddress);
    } catch {
      return {
        success: false,
        error: 'Invalid recipient Solana address'
      };
    }

    logger.info('Creating NFT mint...');

    // Create a new token mint (NFT = mint with 0 decimals and supply of 1)
    const mint = await createMint(
      connection,
      payer,
      payer.publicKey, // Mint authority
      payer.publicKey, // Freeze authority
      0 // 0 decimals for NFT
    );

    logger.info(`Mint created: ${mint.toBase58()}`);

    // Get or create associated token account for recipient
    const recipientTokenAccount = await getOrCreateAssociatedTokenAccount(
      connection,
      payer,
      mint,
      recipientPubkey
    );

    logger.info(`Token account: ${recipientTokenAccount.address.toBase58()}`);

    // Mint exactly 1 token (NFT)
    const mintSignature = await mintTo(
      connection,
      payer,
      mint,
      recipientTokenAccount.address,
      payer,
      1 // Mint exactly 1 token
    );

    logger.info(`Mint signature: ${mintSignature}`);

    // Create Metaplex metadata account so it shows as NFT in wallets
    logger.info('Adding Metaplex metadata...');
    
    try {
      // Derive metadata account PDA
      const [metadataAccount] = PublicKey.findProgramAddressSync(
        [
          Buffer.from('metadata'),
          TOKEN_METADATA_PROGRAM_ID.toBuffer(),
          mint.toBuffer(),
        ],
        TOKEN_METADATA_PROGRAM_ID
      );

      // Metadata URI - must point to a JSON file (not image directly)
      // This JSON contains the image URL following Metaplex standard
      const metadataUri = 'https://raw.githubusercontent.com/AtharvaSachan123/bountychain/master/assets/metadata.json';
      
      // Create metadata instruction
      const createMetadataIx = createCreateMetadataAccountV3Instruction(
        {
          metadata: metadataAccount,
          mint: mint,
          mintAuthority: payer.publicKey,
          payer: payer.publicKey,
          updateAuthority: payer.publicKey,
        },
        {
          createMetadataAccountArgsV3: {
            data: {
              name: metadata.name.slice(0, 32), // Max 32 chars
              symbol: metadata.symbol.slice(0, 10), // Max 10 chars
              uri: metadataUri, // Point to hosted metadata with image
              sellerFeeBasisPoints: 0,
              creators: [
                {
                  address: payer.publicKey,
                  verified: true,
                  share: 100,
                },
              ],
              collection: null,
              uses: null,
            },
            isMutable: true,
            collectionDetails: null,
          },
        }
      );

      // Send metadata transaction
      const metadataTx = new Transaction().add(createMetadataIx);
      const metadataSig = await sendAndConfirmTransaction(connection, metadataTx, [payer]);
      logger.info(`Metadata added: ${metadataSig}`);
    } catch (metadataError: any) {
      logger.warning(`Metadata creation failed: ${metadataError.message}`);
      // Continue anyway - the token is still minted
    }

    // Generate explorer URL
    const explorerUrl = `https://explorer.solana.com/address/${mint.toBase58()}?cluster=${config.solanaNetwork}`;

    // Log metadata for reference
    const metadataJson = createMetadataJson(metadata);
    logger.info('NFT Metadata:');
    logger.json(JSON.parse(metadataJson));

    return {
      success: true,
      mintAddress: mint.toBase58(),
      tokenAccount: recipientTokenAccount.address.toBase58(),
      signature: mintSignature,
      explorerUrl
    };

  } catch (error: any) {
    return {
      success: false,
      error: error.message || 'Failed to mint NFT'
    };
  }
};

/**
 * Generate QR code text for wallet import
 * Users can use this with Phantom wallet
 */
export const generateQRText = (mintAddress: string): string => {
  // Solana Pay URL format for viewing a token
  return `solana:${mintAddress}`;
};

/**
 * Get wallet info
 */
export const getWalletInfo = async (): Promise<{
  address: string;
  balance: number;
  network: string;
}> => {
  const connection = getConnection();
  const wallet = getWallet();
  const balance = await connection.getBalance(wallet.publicKey);

  return {
    address: wallet.publicKey.toBase58(),
    balance: balance / LAMPORTS_PER_SOL,
    network: config.solanaNetwork
  };
};

/**
 * Verify an NFT exists on chain
 */
export const verifyNFT = async (mintAddress: string): Promise<boolean> => {
  try {
    const connection = getConnection();
    const pubkey = new PublicKey(mintAddress);
    const accountInfo = await connection.getAccountInfo(pubkey);
    return accountInfo !== null;
  } catch {
    return false;
  }
};
