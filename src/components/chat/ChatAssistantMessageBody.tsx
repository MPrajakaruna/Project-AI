import ReactMarkdown from "react-markdown";
import remarkBreaks from "remark-breaks";
import type { Components } from "react-markdown";

/**
 * Renders assistant chat text as Markdown so **bold** and lists become real HTML
 * (&lt;strong&gt;, etc.) instead of showing raw asterisks. No raw HTML from the model is executed.
 */
const components: Components = {
  p: ({ children }) => (
    <p className="mb-2 last:mb-0 leading-[inherit] first:mt-0 [&+p]:mt-0">{children}</p>
  ),
  strong: ({ children }) => (
    <strong className="font-semibold text-foreground">{children}</strong>
  ),
  em: ({ children }) => <em className="italic">{children}</em>,
  h1: ({ children }) => (
    <p className="mb-2 text-[1.05em] font-semibold leading-snug text-foreground">{children}</p>
  ),
  h2: ({ children }) => (
    <p className="mb-2 text-[1em] font-semibold leading-snug text-foreground">{children}</p>
  ),
  h3: ({ children }) => (
    <p className="mb-1.5 text-[0.98em] font-semibold leading-snug text-foreground">{children}</p>
  ),
  ul: ({ children }) => (
    <ul className="my-2 list-disc space-y-1 pl-5 text-[inherit] leading-[inherit]">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="my-2 list-decimal space-y-1 pl-5 text-[inherit] leading-[inherit]">{children}</ol>
  ),
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  a: ({ href, children }) => (
    <a
      href={href}
      className="font-medium text-primary underline-offset-2 hover:underline"
      target="_blank"
      rel="noopener noreferrer"
    >
      {children}
    </a>
  ),
  blockquote: ({ children }) => (
    <blockquote className="my-2 border-l-2 border-border/70 pl-3 text-muted-foreground">{children}</blockquote>
  ),
  hr: () => <hr className="my-3 border-border/60" />,
  code: ({ className, children, ...props }) => {
    const isBlock = Boolean(className);
    if (isBlock) {
      return (
        <code
          className="block w-full bg-transparent p-0 font-mono text-[0.85em] leading-relaxed text-foreground"
          {...props}
        >
          {children}
        </code>
      );
    }
    return (
      <code
        className="rounded border border-border/40 bg-muted/50 px-1 py-0.5 font-mono text-[0.9em]"
        {...props}
      >
        {children}
      </code>
    );
  },
  pre: ({ children }) => (
    <pre className="my-2 max-w-full overflow-x-auto rounded-md border border-border/50 bg-muted/40 p-3 font-mono text-xs leading-relaxed">
      {children}
    </pre>
  ),
};

export function ChatAssistantMessageBody({ content }: { content: string }) {
  return (
    <div className="chat-assistant-md max-w-none text-[inherit] leading-[inherit] [&_a]:text-primary">
      <ReactMarkdown remarkPlugins={[remarkBreaks]} components={components}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
