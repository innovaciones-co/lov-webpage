import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  {
    path: 'reset-password',
    renderMode: RenderMode.Client
  },
  {
    path: 'restablecer-contraseña',
    renderMode: RenderMode.Client
  },
  {
    // The link in CYAN's expiry message: one per line.
    path: 'renovar/linea/:subscriberId',
    renderMode: RenderMode.Client
  },
  {
    // The link in the "your plan expires tomorrow" text message: one per customer.
    path: 'renovar/:token',
    renderMode: RenderMode.Client
  },
  {
    path: '**',
    renderMode: RenderMode.Prerender
  },
  {
    path: 'pagos/resultado',
    renderMode: RenderMode.Client
  }
];
