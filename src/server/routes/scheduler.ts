// Tareas programadas: ciclo diario (00:00 UTC) y tarea horaria.
import { Hono } from 'hono';
import { liveCtx } from '../core/devvit.ts';
import { runDailyCycle, runHourly } from '../core/daily.ts';
import { liveReddit } from '../core/redditActions.ts';

export const scheduler = new Hono();

type TaskResponse = { status: 'success' | 'error'; message: string };

scheduler.post('/daily', async (c) => {
  try {
    const result = await runDailyCycle(liveCtx(), liveReddit);
    return c.json<TaskResponse>({
      status: 'success',
      message: `Día ${result.day}: cerrado=${result.closed?.day ?? 'nada'}, creado=${
        result.created?.postId ?? 'ya existía'
      }`,
    });
  } catch (error) {
    console.error('Error en el ciclo diario:', error);
    return c.json<TaskResponse>(
      { status: 'error', message: 'Falló el ciclo diario' },
      500
    );
  }
});

scheduler.post('/hourly', async (c) => {
  try {
    const result = await runHourly(liveCtx(), liveReddit);
    return c.json<TaskResponse>({
      status: 'success',
      message: `Hora recalculada para ${result.day}`,
    });
  } catch (error) {
    console.error('Error en la tarea horaria:', error);
    return c.json<TaskResponse>(
      { status: 'error', message: 'Falló la tarea horaria' },
      500
    );
  }
});
