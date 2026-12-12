import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Clock,
  MessageSquarePlus,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import ContactSupportModal from '../../components/help/ContactSupportModal';
import AppShell from '../../components/shared/AppShell';
import { HELP_ARTICLES, HELP_CATEGORIES } from '../../data/helpContent';

export default function HelpArticlePage() {
  const { slug } = useParams<{ slug: string }>();
  const article = HELP_ARTICLES.find((item) => item.slug === slug);
  const [helpfulVote, setHelpfulVote] = useState<'up' | 'down' | null>(null);
  const [supportModalOpen, setSupportModalOpen] = useState(false);

  if (!article) {
    return (
      <AppShell title="Article Not Found" subtitle="Help & Support Center">
        <div className="help-page">
          <div className="help-empty-card">
            <h3>We couldn’t find that help article</h3>
            <p>The link may have moved or the article identifier is invalid.</p>
            <Link to="/help" className="help-btn help-btn-primary">
              <ArrowLeft size={16} />
              <span>Return to Help Center</span>
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  const categoryMeta = HELP_CATEGORIES.find((c) => c.id === article.category);
  const relatedArticles = article.relatedSlugs
    .map((relSlug) => HELP_ARTICLES.find((a) => a.slug === relSlug))
    .filter((a): a is NonNullable<typeof a> => Boolean(a));

  return (
    <AppShell
      title={article.title}
      subtitle={`${categoryMeta?.title ?? 'Help Guide'} · Updated ${article.lastUpdated}`}
    >
      <div className="help-page">
        <div className="help-breadcrumb-bar">
          <Link to="/help" className="help-back-link">
            <ArrowLeft size={16} />
            <span>Back to Help &amp; Support Center</span>
          </Link>
          <button
            type="button"
            className="help-btn help-btn-primary"
            onClick={() => setSupportModalOpen(true)}
          >
            <MessageSquarePlus size={16} />
            <span>Contact Support</span>
          </button>
        </div>

        <article className="help-article-reader">
          <header className="help-article-reader-head">
            <div className="help-article-meta-row">
              <span className="help-category-pill">{categoryMeta?.title}</span>
              <span className="help-role-pill">
                Applicable roles: {article.roles.join(', ')}
              </span>
              <small>
                <Clock size={13} /> Last updated {article.lastUpdated}
              </small>
            </div>
            <h2>{article.title}</h2>
            <p className="help-article-lead">{article.description}</p>
          </header>

          {article.warnings && article.warnings.length > 0 && (
            <div className="help-warning-box" role="note">
              <AlertTriangle size={19} />
              <div>
                <strong>Important Notice</strong>
                {article.warnings.map((w, idx) => (
                  <p key={idx}>{w}</p>
                ))}
              </div>
            </div>
          )}

          {article.steps && article.steps.length > 0 && (
            <section className="help-article-steps">
              <h3>Step-by-Step Instructions</h3>
              <ol>
                {article.steps.map((step, idx) => (
                  <li key={idx}>
                    <span className="help-step-num">{idx + 1}</span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {(article.sections ?? []).map((section, idx) => (
            <section key={idx} className="help-article-body-section">
              <h3>{section.heading}</h3>
              {section.paragraphs.map((p, pIdx) => (
                <p key={pIdx}>{p}</p>
              ))}
              {section.bullets && (
                <ul>
                  {section.bullets.map((b, bIdx) => (
                    <li key={bIdx}>{b}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}

          <footer className="help-article-footer">
            <div className="help-helpful-controls">
              <span>Was this guide helpful?</span>
              <button
                type="button"
                className={`help-vote-btn ${helpfulVote === 'up' ? 'is-voted' : ''}`}
                onClick={() => setHelpfulVote('up')}
              >
                <ThumbsUp size={15} />
                <span>Yes</span>
              </button>
              <button
                type="button"
                className={`help-vote-btn ${helpfulVote === 'down' ? 'is-voted' : ''}`}
                onClick={() => setHelpfulVote('down')}
              >
                <ThumbsDown size={15} />
                <span>No</span>
              </button>
              {helpfulVote && <small>Feedback recorded. Thank you!</small>}
            </div>

            <button
              type="button"
              className="help-btn help-btn-secondary"
              onClick={() => setSupportModalOpen(true)}
            >
              <MessageSquarePlus size={15} />
              <span>Need further help? Open a Support Request</span>
            </button>
          </footer>
        </article>

        {relatedArticles.length > 0 && (
          <section className="help-section">
            <h3>Related Articles</h3>
            <div className="help-article-grid">
              {relatedArticles.map((rel) => (
                <Link
                  key={rel.slug}
                  to={`/help/articles/${rel.slug}`}
                  className="help-article-card"
                >
                  <span className="help-category-pill">
                    {HELP_CATEGORIES.find((c) => c.id === rel.category)?.title}
                  </span>
                  <h4>{rel.title}</h4>
                  <p>{rel.description}</p>
                  <span className="help-read-link">
                    Read article <ArrowRight size={14} />
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>

      <ContactSupportModal
        open={supportModalOpen}
        onClose={() => setSupportModalOpen(false)}
        initialDestination={article.defaultSupportDestination ?? 'EXAMGUARD_PLATFORM_SUPPORT'}
        initialCategory={article.defaultSupportCategory}
        initialSubject={`Assistance regarding: ${article.title}`}
      />
    </AppShell>
  );
}
