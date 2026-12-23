export interface TeamRoster {
  name: string;
  short: string;
  batters: string[];
  bowlers: string[];
}

export const DEMO_MATCH_ID = 'demo';

export const TEAM_INDIA: TeamRoster = {
  name: 'India',
  short: 'IND',
  batters: [
    'Rohit Sharma',
    'Yashasvi Jaiswal',
    'Virat Kohli',
    'Suryakumar Yadav',
    'Hardik Pandya',
    'Rishabh Pant',
    'Ravindra Jadeja',
    'Axar Patel',
    'Kuldeep Yadav',
    'Jasprit Bumrah',
    'Arshdeep Singh',
  ],
  bowlers: [
    'Jasprit Bumrah',
    'Arshdeep Singh',
    'Hardik Pandya',
    'Kuldeep Yadav',
    'Axar Patel',
  ],
};

export const TEAM_AUSTRALIA: TeamRoster = {
  name: 'Australia',
  short: 'AUS',
  batters: [
    'Travis Head',
    'Mitchell Marsh',
    'Steve Smith',
    'Glenn Maxwell',
    'Josh Inglis',
    'Marcus Stoinis',
    'Tim David',
    'Pat Cummins',
    'Mitchell Starc',
    'Adam Zampa',
    'Josh Hazlewood',
  ],
  bowlers: [
    'Pat Cummins',
    'Mitchell Starc',
    'Josh Hazlewood',
    'Adam Zampa',
    'Marcus Stoinis',
  ],
};

export function getRosterForTeam(teamName: string): TeamRoster {
  return teamName === TEAM_INDIA.name ? TEAM_INDIA : TEAM_AUSTRALIA;
}

export function getOpponentTeam(teamName: string): TeamRoster {
  return teamName === TEAM_INDIA.name ? TEAM_AUSTRALIA : TEAM_INDIA;
}
