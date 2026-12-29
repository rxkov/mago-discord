export const commands = [
  {
    name: 'mago',
    description: 'MAGO OSINT commands',
    options: [
      { type: 1, name: 'ping', description: 'Check bot + MAGO API connectivity' },
      { type: 1, name: 'credits', description: 'Show MAGO credit balance' },
      {
        type: 1, name: 'quote', description: 'Quote a target scan (no charge)',
        options: [
          { type: 3, name: 'target', description: 'Domain, IP, email, username, etc.', required: true },
          { type: 5, name: 'ai', description: 'Include AI analysis', required: false },
          { type: 5, name: 'passive_only', description: 'Passive only (default true)', required: false },
        ],
      },
      {
        type: 1, name: 'scan', description: 'Start a MAGO scan (charges credits)',
        options: [
          { type: 3, name: 'target', description: 'Domain, IP, email, username, etc.', required: true },
          { type: 5, name: 'ai', description: 'Include AI analysis', required: false },
          { type: 5, name: 'passive_only', description: 'Passive only (default true)', required: false },
        ],
      },
      {
        type: 1, name: 'status', description: 'Check scan status',
        options: [
          { type: 3, name: 'order_id', description: 'Order ID', required: true },
        ],
      },
      {
        type: 1, name: 'report', description: 'Get scan report summary',
        options: [
          { type: 3, name: 'order_id', description: 'Order ID', required: true },
        ],
      },
    ],
  },
] as const;
