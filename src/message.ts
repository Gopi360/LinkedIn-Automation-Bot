export function buildIcebreaker(firstName?: string): string {
  const name = firstName?.trim();

  if (name) {
    return `Hi ${name}, happy to connect with you! I'm April, Gopi's assistant. He's currently caught up with something exciting, but I've let him know. He'll reach out to you soon. Feel free to share anything in the meantime!`;
  }

  return `Hey, happy to connect with you! I'm April, Gopi's assistant. He's currently caught up with something exciting, but I've let him know. He'll reach out to you soon. Feel free to share anything in the meantime!`;
}
