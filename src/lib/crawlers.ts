// Crawlers that collect pages to train AI models. They're refused in
// robots.txt; search engines and AI tools that answer with a link back are
// still welcome, so people can find traverse. Add new ones as they appear.
export const AI_TRAINING_CRAWLERS = [
  'GPTBot',            // OpenAI training
  'ClaudeBot',         // Anthropic training
  'anthropic-ai',
  'Google-Extended',   // Gemini training (Google Search is unaffected)
  'Applebot-Extended', // Apple AI training (Apple search is unaffected)
  'CCBot',             // Common Crawl, used by many training sets
  'Bytespider',        // ByteDance
  'meta-externalagent',// Meta AI training
  'FacebookBot',
  'Amazonbot',
  'cohere-ai',
  'cohere-training-data-crawler',
  'Diffbot',
  'omgili',
  'Timpibot',
  'ImagesiftBot',
  'PanguBot',
  'AI2Bot',
];

export function robotsTxt(sitemap: string): string {
  const refuse = AI_TRAINING_CRAWLERS.map(b => `User-agent: ${b}\nDisallow: /\n`).join('\n');
  return `# traverse: search engines welcome. AI training is not.\n# The source is AGPL-3.0; the content and name are not training data.\n\n${refuse}\nUser-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${sitemap}\n`;
}
