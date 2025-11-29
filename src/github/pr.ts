import axios from 'axios';
import { config } from '../utils/config';

const GITHUB_API_BASE = 'https://api.github.com';

const getHeaders = () => ({
  Authorization: `token ${config.githubToken}`,
  Accept: 'application/vnd.github.v3+json',
  'User-Agent': 'BountyChain-CLI'
});

export interface PullRequest {
  number: number;
  title: string;
  body: string;
  state: string;
  html_url: string;
  head: {
    ref: string;
    sha: string;
  };
  base: {
    ref: string;
  };
  user: {
    login: string;
  };
  merged: boolean;
  mergeable: boolean | null;
}

export interface PRFile {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  changes: number;
  patch?: string;
}

export const pr = {
  /**
   * Parse PR URL to extract owner, repo, and PR number
   */
  parsePRUrl: (url: string): { owner: string; repo: string; prNumber: number } | null => {
    const match = url.match(/github\.com\/([^\/]+)\/([^\/]+)\/pull\/(\d+)/);
    if (match) {
      return {
        owner: match[1],
        repo: match[2],
        prNumber: parseInt(match[3], 10)
      };
    }
    return null;
  },

  /**
   * Merge a PR
   */
  merge: async (owner: string, repo: string, prNumber: number, options?: {
    commitTitle?: string;
    commitMessage?: string;
    mergeMethod?: 'merge' | 'squash' | 'rebase';
  }): Promise<{ sha: string; merged: boolean; message: string }> => {
    const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/pulls/${prNumber}/merge`;
    
    const response = await axios.put(url, {
      commit_title: options?.commitTitle,
      commit_message: options?.commitMessage,
      merge_method: options?.mergeMethod || 'squash'
    }, {
      headers: getHeaders()
    });

    return response.data;
  },

  /**
   * Get PR details
   */
  get: async (owner: string, repo: string, prNumber: number): Promise<PullRequest> => {
    const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/pulls/${prNumber}`;
    
    const response = await axios.get(url, {
      headers: getHeaders()
    });

    return response.data;
  },

  /**
   * Get PR files (with diffs)
   */
  getFiles: async (owner: string, repo: string, prNumber: number): Promise<PRFile[]> => {
    const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/pulls/${prNumber}/files`;
    
    const response = await axios.get(url, {
      headers: getHeaders()
    });

    return response.data;
  },

  /**
   * Get the full diff of a PR
   */
  getDiff: async (owner: string, repo: string, prNumber: number): Promise<string> => {
    const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/pulls/${prNumber}`;
    
    const response = await axios.get(url, {
      headers: {
        ...getHeaders(),
        Accept: 'application/vnd.github.v3.diff'
      }
    });

    return response.data;
  },

  /**
   * Extract linked issue numbers from PR body
   * Looks for patterns like "Fixes #123", "Closes #456", "Resolves #789"
   */
  extractLinkedIssues: (prBody: string): number[] => {
    const patterns = [
      /(?:fix(?:es)?|close[sd]?|resolve[sd]?)\s*#(\d+)/gi
    ];

    const issues: number[] = [];
    
    for (const pattern of patterns) {
      let match;
      while ((match = pattern.exec(prBody)) !== null) {
        const issueNum = parseInt(match[1], 10);
        if (!issues.includes(issueNum)) {
          issues.push(issueNum);
        }
      }
    }

    return issues;
  },

  /**
   * Add a comment to a PR
   */
  addComment: async (owner: string, repo: string, prNumber: number, body: string): Promise<void> => {
    const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/issues/${prNumber}/comments`;
    
    await axios.post(url, { body }, {
      headers: getHeaders()
    });
  },

  /**
   * Get commits in a PR
   */
  getCommits: async (owner: string, repo: string, prNumber: number): Promise<any[]> => {
    const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/pulls/${prNumber}/commits`;
    
    const response = await axios.get(url, {
      headers: getHeaders()
    });

    return response.data;
  },

  /**
   * Verify repository exists and is accessible
   */
  verifyRepo: async (owner: string, repo: string): Promise<boolean> => {
    try {
      const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}`;
      await axios.get(url, {
        headers: getHeaders()
      });
      return true;
    } catch {
      return false;
    }
  },

  /**
   * Get repository file tree
   */
  getRepoTree: async (owner: string, repo: string, branch: string = 'main'): Promise<any[]> => {
    try {
      const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`;
      const response = await axios.get(url, {
        headers: getHeaders()
      });
      return response.data.tree || [];
    } catch {
      // Try 'master' branch if 'main' fails
      try {
        const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/git/trees/master?recursive=1`;
        const response = await axios.get(url, {
          headers: getHeaders()
        });
        return response.data.tree || [];
      } catch {
        return [];
      }
    }
  },

  /**
   * Get file content from repo
   */
  getFileContent: async (owner: string, repo: string, path: string): Promise<string> => {
    const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/contents/${path}`;
    
    const response = await axios.get(url, {
      headers: getHeaders()
    });

    // Content is base64 encoded
    const content = Buffer.from(response.data.content, 'base64').toString('utf-8');
    return content;
  },

  /**
   * Get repository README
   */
  getReadme: async (owner: string, repo: string): Promise<string> => {
    try {
      const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/readme`;
      const response = await axios.get(url, {
        headers: getHeaders()
      });
      return Buffer.from(response.data.content, 'base64').toString('utf-8');
    } catch {
      return '';
    }
  },

  /**
   * Get comments on a PR
   */
  getComments: async (owner: string, repo: string, prNumber: number): Promise<Array<{user: string, body: string}>> => {
    const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/issues/${prNumber}/comments`;
    
    const response = await axios.get(url, {
      headers: getHeaders()
    });

    return response.data.map((c: any) => ({
      user: c.user.login,
      body: c.body
    }));
  },

  /**
   * Extract Solana wallet address from PR body or comments
   * Looks for patterns like:
   * - "Wallet: 7xKXabc123..."
   * - "Solana: 7xKXabc123..."
   * - "solana-wallet: 7xKXabc123..."
   * - Or just a valid Solana address (32-44 base58 chars)
   */
  extractWalletAddress: async (owner: string, repo: string, prNumber: number): Promise<string | null> => {
    // Solana addresses are 32-44 characters, base58 encoded
    const solanaAddressRegex = /\b([1-9A-HJ-NP-Za-km-z]{32,44})\b/g;
    
    // More specific patterns with labels
    const labeledPatterns = [
      /(?:wallet|solana|sol|address|reward)[:\s]+([1-9A-HJ-NP-Za-km-z]{32,44})/gi,
      /\*\*wallet\*\*[:\s]+([1-9A-HJ-NP-Za-km-z]{32,44})/gi,
    ];

    try {
      // First, check PR body
      const prData = await pr.get(owner, repo, prNumber);
      const prBody = prData.body || '';

      // Try labeled patterns first (more reliable)
      for (const pattern of labeledPatterns) {
        const match = pattern.exec(prBody);
        if (match) {
          return match[1];
        }
      }

      // Check PR comments
      const comments = await pr.getComments(owner, repo, prNumber);
      
      // Look in comments from the PR author first
      const authorComments = comments.filter(c => c.user === prData.user.login);
      for (const comment of authorComments) {
        for (const pattern of labeledPatterns) {
          pattern.lastIndex = 0; // Reset regex
          const match = pattern.exec(comment.body);
          if (match) {
            return match[1];
          }
        }
      }

      // Fallback: look for any Solana-like address in PR body
      const addressMatch = solanaAddressRegex.exec(prBody);
      if (addressMatch) {
        return addressMatch[1];
      }

      return null;
    } catch {
      return null;
    }
  }
};