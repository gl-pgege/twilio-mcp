import { isRouteErrorResponse, Link, useRouteError } from 'react-router';

export const RouteError = () => {
  const error = useRouteError();
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : error instanceof Error
      ? error.message
      : 'Something went wrong';

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4">
      <h1 className="text-2xl font-semibold">{message}</h1>
      <Link to="/" className="text-primary underline">
        Back home
      </Link>
    </div>
  );
};
