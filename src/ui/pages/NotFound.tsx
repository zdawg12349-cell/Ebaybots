import { Link } from 'react-router-dom';
import { Bot } from 'lucide-react';
import { useTitle } from '../hooks';
import { SearchBar } from '../layout/SearchBar';

export default function NotFound() {
  useTitle('Page not found');
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center py-16 text-center">
      <Bot size={64} className="text-bb-teal" aria-hidden />
      <h1 className="mt-4 text-3xl font-black">Beep boop. Page not found.</h1>
      <p className="mt-2 text-fg-2">Our bots searched every shelf, but this page doesn’t exist. Try searching instead:</p>
      <SearchBar className="mt-6 w-full" />
      <Link to="/" className="btn-primary mt-6">
        Back to home
      </Link>
    </div>
  );
}
