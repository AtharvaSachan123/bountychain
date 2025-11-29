import * as fs from 'fs';
import * as path from 'path';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

export interface RepoConfig {
  owner: string;
  repo: string;
  url: string;
}

export interface Bounty {
  id: string;
  title: string;
  description: string;
  difficulty: 'easy' | 'medium' | 'hard';
  estimatedTime: string;
  issue?: number;
  status: 'open' | 'claimed' | 'completed';
  prNumber?: number;
  completedBy?: string;
  nftMint?: string;
  createdAt: string;
  completedAt?: string;
}

export interface BountyData {
  repo?: RepoConfig;
  bounties: Record<string, Bounty>;
  lastScan?: Bounty[];
}

const CONFIG_DIR = path.join(process.cwd(), 'data');
const CONFIG_FILE = path.join(CONFIG_DIR, 'bounties.json');

export const config = {
  // Environment variables
  githubToken: process.env.GITHUB_TOKEN || '',
  solanaNetwork: process.env.SOLANA_NETWORK || 'devnet',
  solanaPrivateKey: process.env.SOLANA_PRIVATE_KEY || '',
  // Neurolink uses its own config via `pnpm dlx @juspay/neurolink setup`
  // Provider keys (OpenAI, Anthropic, etc.) are configured through Neurolink

  // Ensure config directory exists
  ensureConfigDir: () => {
    if (!fs.existsSync(CONFIG_DIR)) {
      fs.mkdirSync(CONFIG_DIR, { recursive: true });
    }
    if (!fs.existsSync(CONFIG_FILE)) {
      fs.writeFileSync(CONFIG_FILE, JSON.stringify({ bounties: {} }, null, 2));
    }
  },

  // Load bounty data
  loadData: (): BountyData => {
    config.ensureConfigDir();
    try {
      const data = fs.readFileSync(CONFIG_FILE, 'utf-8');
      return JSON.parse(data);
    } catch {
      return { bounties: {} };
    }
  },

  // Save bounty data
  saveData: (data: BountyData) => {
    config.ensureConfigDir();
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(data, null, 2));
  },

  // Get repo config
  getRepo: (): RepoConfig | null => {
    const data = config.loadData();
    return data.repo || null;
  },

  // Set repo config
  setRepo: (repoConfig: RepoConfig) => {
    const data = config.loadData();
    data.repo = repoConfig;
    config.saveData(data);
  },

  // Get all bounties
  getBounties: (): Record<string, Bounty> => {
    const data = config.loadData();
    return data.bounties || {};
  },

  // Save a bounty
  saveBounty: (bounty: Bounty) => {
    const data = config.loadData();
    data.bounties[bounty.id] = bounty;
    config.saveData(data);
  },

  // Update bounty
  updateBounty: (id: string, updates: Partial<Bounty>) => {
    const data = config.loadData();
    if (data.bounties[id]) {
      data.bounties[id] = { ...data.bounties[id], ...updates };
      config.saveData(data);
    }
  },

  // Save last scan results
  saveLastScan: (bounties: Bounty[]) => {
    const data = config.loadData();
    data.lastScan = bounties;
    config.saveData(data);
  },

  // Get last scan results
  getLastScan: (): Bounty[] | null => {
    const data = config.loadData();
    return data.lastScan || null;
  },

  // Validate GitHub token
  hasGithubToken: (): boolean => {
    return !!config.githubToken && config.githubToken !== 'your_github_pat_here';
  },

  // Parse GitHub URL
  parseGitHubUrl: (url: string): RepoConfig | null => {
    const patterns = [
      /github\.com\/([^\/]+)\/([^\/]+)/,
      /github\.com:([^\/]+)\/([^\/]+)/
    ];

    for (const pattern of patterns) {
      const match = url.match(pattern);
      if (match) {
        return {
          owner: match[1],
          repo: match[2].replace('.git', ''),
          url: url
        };
      }
    }
    return null;
  }
};
