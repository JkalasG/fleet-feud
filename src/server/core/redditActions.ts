// Acciones reales sobre Reddit para el ciclo diario.
import { reddit } from '@devvit/web/server';
import type { RedditActions } from './daily.ts';

const isPostId = (id: string): id is `t3_${string}` => id.startsWith('t3_');

export const liveReddit: RedditActions = {
  createPost: async (poll) => {
    const post = await reddit.submitCustomPost({
      title: `⚓ Fleet Feud: ${poll.emojiA} ${poll.question} ${poll.emojiB}`,
    });
    return { id: post.id };
  },
  postComment: async (postId, text) => {
    if (!isPostId(postId)) throw new Error(`Id de post no válido: ${postId}`);
    await reddit.submitComment({ id: postId, text, runAs: 'APP' });
  },
};
