import { ConfigProvider } from 'antd';
import type { ReactNode } from 'react';
import type { Components } from 'react-markdown';
import ReactMarkdownCustom from '@app/components/ReactMarkdownCustom';
/// #if APP
import ModLink from '../ModLink';
import { getModLinkId } from '../modLinkId';
/// #endif

declare const WEBPACK_IS_APP: boolean;

/// #if APP
// A link to a mod's page on windhawk.net opens the mod here, the page being
// what this screen is the app's version of. The website is that page's own
// host, and follows the link as written.
function renderModLink(href: string, children: ReactNode) {
  const modId = getModLinkId(href);
  return modId === undefined ? undefined : (
    <ModLink modId={modId} href={href}>
      {children}
    </ModLink>
  );
}
/// #endif

interface Props {
  markdown: string;
  isLocalMod?: boolean;
}

function ModDetailsReadme({ markdown, isLocalMod }: Props) {
  const isWhamPreview = document.body.hasAttribute('data-wham-preview');
  // Only use custom components for non-local mods to transform image URLs.
  const customComponents: Components | undefined = isLocalMod ? undefined : {
    img: ({ node, src, alt, ...props }) => {
      // Transform certain image URLs to go through our image proxy. This
      // ensures that the original images are available even if they're removed
      // from the original hosting site. Also, Imgur is blocked in the UK, so
      // this makes Imgur images accessible there.
      if (
        src &&
        (src.startsWith('https://i.imgur.com/') ||
          (src.startsWith('https://raw.githubusercontent.com/') &&
            !src.startsWith('https://raw.githubusercontent.com/ramensoftware/')))
      ) {
        const proxySrc = `https://mods.windhawk.net/images/${src.slice('https://'.length)}`;
        if (!isWhamPreview) {
          return <img src={proxySrc} alt={alt} {...props} />;
        }
        // A Draft can reference an image before the proxy has a copy.
        return (
          <img
            src={src}
            alt={alt}
            {...props}
            onError={({ currentTarget }) => {
              if (currentTarget.getAttribute('src') !== proxySrc) currentTarget.src = proxySrc;
            }}
          />
        );
      }

      return <img src={src} alt={alt} {...props} />;
    }
  };

  return (
    <ConfigProvider direction="ltr">
      <ReactMarkdownCustom
        markdown={markdown}
        components={customComponents}
        direction="ltr"
        renderLink={WEBPACK_IS_APP ? renderModLink : undefined}
      />
    </ConfigProvider>
  );
}

export default ModDetailsReadme;
