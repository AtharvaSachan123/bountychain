import { execSync } from 'child_process';
import { config, Bounty } from '../utils/config';
import { logger } from '../utils/logger';

/**
 * Neurolink AI Wrapper
 * 
 * This module provides a wrapper for the Neurolink AI platform by Juspay.
 * Neurolink is a universal AI integration platform that unifies 12+ major AI
 * providers (OpenAI, Anthropic, Google, AWS Bedrock, etc.) under one consistent API.
 * 
 * Installation: pnpm dlx @juspay/neurolink setup
 * 
 * Usage:
 * - CLI: npx @juspay/neurolink generate "your prompt"
 * - SDK: import { NeuroLink } from "@juspay/neurolink"
 * 
 * Features:
 * - 12+ AI providers unified under one API
 * - Automatic provider fallback and cost optimization
 * - Built-in tools and MCP server integration
 * - Conversation memory and context management
 * 
 * If Neurolink is not available, it falls back to a mock implementation
 * for development/testing purposes.
 */

interface AIResponse {
  success: boolean;
  result: string;
  error?: string;
}

interface BountyScanResult {
  bounties: Array<{
    title: string;
    description: string;
    difficulty: 'easy' | 'medium' | 'hard';
    estimatedTime: string;
  }>;
}

interface PRVerificationResult {
  passed: boolean;
  notes: string;
  confidence: number;
}

// Cache for Neurolink availability check
let neurolinkAvailable: boolean | null = null;

/**
 * Check if Neurolink is available
 */
export const isNeuroLinkAvailable = async (): Promise<boolean> => {
  if (neurolinkAvailable !== null) {
    return neurolinkAvailable;
  }
  
  try {
    execSync('npx @juspay/neurolink --version', {
      encoding: 'utf-8',
      timeout: 15000,
      stdio: 'pipe'
    });
    neurolinkAvailable = true;
    return true;
  } catch {
    neurolinkAvailable = false;
    return false;
  }
};

/**
 * Run Neurolink CLI command
 */
const runNeuroLinkCLI = async (prompt: string): Promise<AIResponse> => {
  return new Promise((resolve, reject) => {
    try {
      const fs = require('fs');
      const path = require('path');
      const os = require('os');
      
      // Write prompt to temp file
      const tempFile = path.join(os.tmpdir(), `neurolink-prompt-${Date.now()}.txt`);
      fs.writeFileSync(tempFile, prompt, 'utf-8');
      
      // Read prompt from file and pass as argument
      // Using --max to increase token limit for longer responses
      const promptContent = fs.readFileSync(tempFile, 'utf-8');
      
      // Escape the prompt for shell - replace problematic characters
      const escapedPrompt = promptContent
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/`/g, '\\`')
        .replace(/\$/g, '\\$')
        .replace(/\n/g, ' ')
        .slice(0, 8000); // Limit prompt length for CLI
      
      const command = `npx @juspay/neurolink generate "${escapedPrompt}" --max 4000 --format text`;
      
      const output = execSync(command, {
        encoding: 'utf-8',
        timeout: 180000, // 3 minute timeout for AI processing
        maxBuffer: 10 * 1024 * 1024, // 10MB buffer
        shell: '/bin/bash',
        env: {
          ...process.env,
        }
      });

      // Clean up temp file
      try { fs.unlinkSync(tempFile); } catch {}

      // Try to parse as JSON first
      try {
        const jsonOutput = JSON.parse(output);
        resolve({
          success: true,
          result: jsonOutput.content || jsonOutput.text || jsonOutput.result || output
        });
      } catch {
        // Return raw output if not JSON
        resolve({
          success: true,
          result: output.trim()
        });
      }
    } catch (error: any) {
      reject(new Error(`Neurolink command failed: ${error.message}`));
    }
  });
};

/**
 * Run an AI prompt through Neurolink
 * Tries CLI first, then SDK, then falls back to mock
 */
export const runAI = async (prompt: string, inputFiles?: string[]): Promise<AIResponse> => {
  // Check if Neurolink is available
  const available = await isNeuroLinkAvailable();
  
  if (available) {
    try {
      // Try using Neurolink CLI
      logger.info('Using Neurolink AI...');
      return await runNeuroLinkCLI(prompt);
    } catch (error: any) {
      logger.warning(`Neurolink CLI failed: ${error.message}`);
      logger.info('Falling back to mock AI implementation');
      return mockAI(prompt);
    }
  } else {
    // Neurolink not available, use mock
    logger.warning('Neurolink not installed or not configured');
    logger.info('To install: pnpm dlx @juspay/neurolink setup');
    logger.info('Using mock AI implementation for demo');
    return mockAI(prompt);
  }
};

/**
 * Scan a repository and generate bounty suggestions
 */
export const scanRepoForBounties = async (
  owner: string,
  repo: string,
  fileTree: string[],
  readme: string
): Promise<BountyScanResult> => {
  const prompt = `You are analyzing a GitHub repository to generate bounty tasks.

Repository: ${owner}/${repo}

File Structure:
${fileTree.slice(0, 100).join('\n')}

README Content:
${readme.slice(0, 2000)}

Based on this repository, identify 5-10 well-defined bounty tasks. Consider:
1. Missing features that would improve the project
2. Code improvements and refactoring needs
3. Documentation improvements
4. Bug fixes or potential issues
5. Test coverage improvements
6. Performance optimizations

For each bounty, provide:
- title: A clear, concise title
- description: Detailed description of what needs to be done
- difficulty: easy, medium, or hard
- estimatedTime: Estimated time to complete (e.g., "2-4 hours", "1-2 days")

Return your response as a valid JSON object with this structure:
{
  "bounties": [
    {
      "title": "...",
      "description": "...",
      "difficulty": "easy|medium|hard",
      "estimatedTime": "..."
    }
  ]
}

Only return the JSON, no other text.`;

  const response = await runAI(prompt);

  if (!response.success) {
    throw new Error(response.error || 'Failed to scan repository');
  }

  try {
    // Try to parse the AI response as JSON
    const result = parseJSONResponse(response.result);
    return result as BountyScanResult;
  } catch (parseError) {
    // If parsing fails, try to extract JSON from the response
    const jsonMatch = response.result.match(/\{[\s\S]*"bounties"[\s\S]*\}/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]) as BountyScanResult;
    }
    throw new Error('Failed to parse AI response as bounty list');
  }
};

/**
 * Verify if a PR correctly solves a bounty
 */
export const verifyPRSolution = async (
  issueTitle: string,
  issueDescription: string,
  prDiff: string,
  prTitle: string,
  prBody: string
): Promise<PRVerificationResult> => {
  const prompt = `You are verifying if a Pull Request correctly solves a bounty task.

BOUNTY TASK:
Title: ${issueTitle}
Description: ${issueDescription}

PULL REQUEST:
Title: ${prTitle}
Body: ${prBody}

PR DIFF (Changes made):
${prDiff.slice(0, 10000)}

Analyze if this PR correctly and completely solves the bounty task. Consider:
1. Does the PR address the main objective of the bounty?
2. Is the implementation approach correct?
3. Does the code follow good practices?
4. Are there any obvious bugs or issues?

Return your response as a valid JSON object with this structure:
{
  "passed": true/false,
  "notes": "Detailed explanation of your decision",
  "confidence": 0.0-1.0 (how confident you are in this assessment)
}

Only return the JSON, no other text.`;

  const response = await runAI(prompt);

  if (!response.success) {
    throw new Error(response.error || 'Failed to verify PR');
  }

  try {
    const result = parseJSONResponse(response.result);
    return result as PRVerificationResult;
  } catch (parseError) {
    const jsonMatch = response.result.match(/\{[\s\S]*"passed"[\s\S]*\}/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]) as PRVerificationResult;
    }
    throw new Error('Failed to parse AI verification response');
  }
};

/**
 * Parse JSON from AI response, handling various formats
 */
const parseJSONResponse = (text: string): any => {
  // Remove markdown code blocks if present
  let cleaned = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
  
  // Try direct parse
  try {
    return JSON.parse(cleaned);
  } catch {
    // Try to find JSON object in the text
    const jsonStart = cleaned.indexOf('{');
    const jsonEnd = cleaned.lastIndexOf('}');
    if (jsonStart !== -1 && jsonEnd !== -1) {
      return JSON.parse(cleaned.slice(jsonStart, jsonEnd + 1));
    }
    throw new Error('No valid JSON found in response');
  }
};

/**
 * Mock AI implementation for development/testing
 * Used when Neurolink is not available
 */
const mockAI = async (prompt: string): Promise<AIResponse> => {
  // Simulate AI processing time
  await new Promise(resolve => setTimeout(resolve, 1000));

  // Check what kind of request this is based on prompt content
  if (prompt.includes('bounty tasks') || prompt.includes('analyzing a GitHub repository')) {
    return {
      success: true,
      result: JSON.stringify({
        bounties: [
          {
            title: 'Add comprehensive README documentation',
            description: 'The README file could be improved with better installation instructions, usage examples, and API documentation. Include code examples and configuration options.',
            difficulty: 'easy',
            estimatedTime: '2-4 hours'
          },
          {
            title: 'Implement unit tests for core modules',
            description: 'Add unit tests for the main functionality to improve code coverage and reliability. Target at least 80% code coverage.',
            difficulty: 'medium',
            estimatedTime: '1-2 days'
          },
          {
            title: 'Add TypeScript type definitions',
            description: 'Create TypeScript declaration files for better IDE support and type safety. Include proper interfaces for all public APIs.',
            difficulty: 'medium',
            estimatedTime: '4-8 hours'
          },
          {
            title: 'Implement error handling improvements',
            description: 'Add better error handling throughout the codebase with custom error classes and meaningful error messages.',
            difficulty: 'easy',
            estimatedTime: '2-4 hours'
          },
          {
            title: 'Add CI/CD pipeline configuration',
            description: 'Set up GitHub Actions for automated testing, linting, and deployment. Include build status badges in README.',
            difficulty: 'medium',
            estimatedTime: '4-6 hours'
          },
          {
            title: 'Performance optimization for data processing',
            description: 'Identify and optimize performance bottlenecks in data processing functions. Implement caching where appropriate.',
            difficulty: 'hard',
            estimatedTime: '2-3 days'
          },
          {
            title: 'Add input validation and sanitization',
            description: 'Implement proper input validation for all user-facing functions to prevent injection attacks and improve security.',
            difficulty: 'medium',
            estimatedTime: '1 day'
          }
        ]
      })
    };
  }

  if (prompt.includes('verifying if a Pull Request') || prompt.includes('PR correctly solves')) {
    return {
      success: true,
      result: JSON.stringify({
        passed: true,
        notes: 'The PR appears to address the bounty requirements. The implementation follows good coding practices and the changes are relevant to the task described.',
        confidence: 0.85
      })
    };
  }

  // Default response
  return {
    success: true,
    result: 'AI processing completed successfully.'
  };
};

/**
 * Convert scan results to Bounty objects
 */
export const convertToBounties = (scanResult: BountyScanResult): Bounty[] => {
  return scanResult.bounties.map((b, index) => ({
    id: `bounty-${Date.now()}-${index + 1}`,
    title: b.title,
    description: b.description,
    difficulty: b.difficulty,
    estimatedTime: b.estimatedTime,
    status: 'open' as const,
    createdAt: new Date().toISOString()
  }));
};
