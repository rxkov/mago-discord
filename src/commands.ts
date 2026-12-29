export const commands = [
  {
    name: 'scan',
    description: 'Scan OSINT de um alvo (MAGO)',
    options: [
      {
        type: 3,
        name: 'target',
        description: 'domínio, IP, email ou username (ex: mago.team)',
        required: true,
      },
    ],
  },
] as const;
