import { createBrowserRouter, RouterProvider } from 'react-router';
import { AppLayout } from '@/components/layouts/app-layout';
import { RouteError } from '@/components/errors/route-error';
import { CallRoute } from './routes/call';
import { CallsRoute } from './routes/calls';
import { NotFoundRoute } from './routes/not-found';

const router = createBrowserRouter([
  {
    path: '/',
    element: <AppLayout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <CallsRoute /> },
      { path: 'calls/:id', element: <CallRoute /> },
      { path: '*', element: <NotFoundRoute /> },
    ],
  },
]);

export const AppRouter = () => <RouterProvider router={router} />;
