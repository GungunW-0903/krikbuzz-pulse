import type { MatchMeta, TeamFixture } from './types.js';

export const DEMO_MATCH_ID = 'demo';

/**
 * Fictionalized T20 Championship Final fixture (zero trademarked team names/logos).
 */
export const MUMBAI_MAVERICKS: TeamFixture = {
  name: 'Mumbai Mavericks',
  short: 'MM',
  batters: [
    'Aarav Kulkarni',
    'Devansh Nair',
    'Raghav Mehta',
    'Siddharth Joshi',
    'Kabir Deshmukh',
    'Pranav Rao',
    'Nikhil Sawant',
    'Varun Kamath',
    'Harshil Patel',
    'Tanmay Iyer',
    'Kunal Verma',
  ],
  bowlers: [
    'Tanmay Iyer',
    'Kunal Verma',
    'Harshil Patel',
    'Nikhil Sawant',
    'Kabir Deshmukh',
  ],
};

export const BENGALURU_BLAZERS: TeamFixture = {
  name: 'Bengaluru Blazers',
  short: 'BB',
  batters: [
    'Vikramaditya Gowda',
    'Karthik Reddy',
    'Rohan Kulkarni',
    'Aditya Shetty',
    'Arjun Malhotra',
    'Sameer Khan',
    'Tejas Rao',
    'Dhruv Menon',
    'Yashwant Sharma',
    'Manav Bhat',
    'Zain Mirza',
  ],
  bowlers: [
    'Yashwant Sharma',
    'Manav Bhat',
    'Zain Mirza',
    'Dhruv Menon',
    'Sameer Khan',
  ],
};

export function createDemoMatchMeta(oversLimit = 20): MatchMeta {
  return {
    id: DEMO_MATCH_ID,
    title: 'T20 Championship Final · Mumbai Mavericks vs Bengaluru Blazers',
    venue: 'Marine Drive Oval, Mumbai',
    oversLimit,
    teamA: MUMBAI_MAVERICKS,
    teamB: BENGALURU_BLAZERS,
  };
}

export function getTeamRoster(meta: MatchMeta, teamName: string): TeamFixture {
  return teamName === meta.teamA.name ? meta.teamA : meta.teamB;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '??';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
