import { useEffect } from 'react';
import { site } from '../site';

export function usePageTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} | ${site.handle}` : `${site.handle} | Software developer`;
  }, [title]);
}
