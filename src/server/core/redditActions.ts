// Acciones reales sobre Reddit para el ciclo diario.
import { context, reddit } from '@devvit/web/server';
import type { RedditActions } from './daily.ts';
import { howToComment } from './howto.ts';

const isPostId = (id: string): id is `t3_${string}` => id.startsWith('t3_');

export const liveReddit: RedditActions = {
  createPost: async (poll) => {
    const post = await reddit.submitCustomPost({
      title: `⚓ Fleet Feud: ${poll.emojiA} ${poll.question} ${poll.emojiB}`,
    });
    // Las reglas en un comentario fijado ayudan a quien llega sin saber jugar. Si falla, el post sigue valiendo.
    try {
      const help = await reddit.submitComment({ id: post.id, text: howToComment(), runAs: 'APP' });
      await help.distinguish(true);
    } catch (error) {
      console.error('No se pudo publicar o fijar el comentario de ayuda:', error);
    }
    return { id: post.id };
  },
  postComment: async (postId, text) => {
    if (!isPostId(postId)) throw new Error(`Id de post no válido: ${postId}`);
    await reddit.submitComment({ id: postId, text, runAs: 'APP' });
  },
  topComments: async (postId) => {
    if (!isPostId(postId)) return [];
    const comments = await reddit
      .getComments({ postId, sort: 'top', limit: 100, pageSize: 100 })
      .all();
    return comments.map((comment) => ({
      id: comment.id,
      author: comment.authorName,
      body: comment.body,
      score: comment.score,
    }));
  },
  setFlair: async (username, text) => {
    await reddit.setUserFlair({ subredditName: context.subredditName, username, text });
  },
};
