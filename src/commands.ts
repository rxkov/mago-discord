export const commands = [
  {
    name: 'scan',
    description: 'Run a full OSINT scan on a target',
    options: [
      {
        type: 3,
        name: 'target',
        description: 'Domain, IP, email, or username (e.g. mago.team)',
        required: true,
      },
    ],
  },
] as const;
