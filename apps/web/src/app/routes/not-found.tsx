import { Link } from 'react-router';

export const NotFoundRoute = () => (
  <div className="flex flex-col items-start gap-3">
    <h1 className="text-2xl font-semibold">Page not found</h1>
    <Link to="/" className="text-primary underline">
      Back home
    </Link>
  </div>
);
