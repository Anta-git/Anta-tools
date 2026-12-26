/** Public identity used across the site. Change it here and it changes everywhere. */
export const site = {
  handle: 'Antawoo',
  github: 'https://github.com/Anta-git',
  repo: 'https://github.com/Anta-git/Anta-tools',
} as const;

/** Link to a file or folder in the repository. */
export const sourceUrl = (path: string) => `${site.repo}/tree/main/${path}`;
