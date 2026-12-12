import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  ChevronDown,
  Clock,
  Compass,
  FileText,
  GraduationCap,
  HelpCircle,
  Inbox,
  LifeBuoy,
  Lock,
  MessageSquarePlus,
  Search,
  Shield,
  ThumbsDown,
  ThumbsUp,
  Ticket,
  Wrench,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import ContactSupportModal from '../../components/help/ContactSupportModal';
import AppShell from '../../components/shared/AppShell';
import { HELP_ARTICLES, HELP_CATEGORIES, HELP_FAQS } from '../../data/helpContent';
import { useAuth } from '../../hooks/useAuth';
import type {
  HelpCategoryId,
  SupportCategory,
  SupportDestination,
  UserRole,
} from '../../types/support';

const CATEGORY_ICONS: Record<string, typeof Compass> = {
  Compass,
  GraduationCap,
  BookOpen,
  Briefcase,
  Shield,
  Wrench,
  Lock,
  HelpCircle,
};

export default function HelpCenter() {
  const { user } = useAuth();
  const role = (user?.role ?? 'STUDENT') as UserRole;

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<HelpCategoryId | 'ALL'>('ALL');
  const [roleScope, setRoleScope] = useState<'MY_ROLE' | 'ALL_ROLES'>('MY_ROLE');
  const [faqCategory, setFaqCategory] = useState<HelpCategoryId | 'ALL'>('ALL');
  const [openFaqIds, setOpenFaqIds] = useState<Record<string, boolean>>({
    'faq-camera-not-working': true,
    'faq-access-examination': true,
  });
  const [faqVotes, setFaqVotes] = useState<Record<string, 'up' | 'down'>>(() => {
    try {
      return JSON.parse(localStorage.getItem('examguard_faq_votes') || '{}');
    } catch {
      return {};
    }
  });

  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [modalDestination, setModalDestination] =
    useState<SupportDestination>('EXAMGUARD_PLATFORM_SUPPORT');
  const [modalCategory, setModalCategory] = useState<SupportCategory | undefined>(undefined);
  const [modalSubject, setModalSubject] = useState('');

  function openSupportWith(
    destination: SupportDestination,
    category?: SupportCategory,
    subject = '',
  ) {
    setModalDestination(destination);
    setModalCategory(category);
    setModalSubject(subject);
    setSupportModalOpen(true);
  }

  function recordFaqVote(faqId: string, vote: 'up' | 'down') {
    setFaqVotes((prev) => {
      const next = { ...prev, [faqId]: vote };
      try {
        localStorage.setItem('examguard_faq_votes', JSON.stringify(next));
      } catch {
        // Ignore storage quota issues
      }
      return next;
    });
  }

  const normalizedQuery = query.trim().toLowerCase();

  const visibleArticles = useMemo(() => {
    return HELP_ARTICLES.filter((article) => {
      if (roleScope === 'MY_ROLE' && !article.roles.includes(role)) {
        return false;
      }
      if (
        selectedCategory !== 'ALL' &&
        selectedCategory !== 'faqs' &&
        article.category !== selectedCategory
      ) {
        return false;
      }
      if (!normalizedQuery) return true;

      const haystack = [
        article.title,
        article.description,
        ...article.keywords,
        ...(article.steps ?? []),
        ...(article.sections ?? []).flatMap((s) => [s.heading, ...s.paragraphs]),
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(normalizedQuery);
    });
  }, [roleScope, role, selectedCategory, normalizedQuery]);

  const visibleFaqs = useMemo(() => {
    return HELP_FAQS.filter((faq) => {
      if (roleScope === 'MY_ROLE' && !faq.roles.includes(role)) {
        return false;
      }
      const activeCat =
        selectedCategory !== 'ALL' && selectedCategory !== 'faqs'
          ? selectedCategory
          : faqCategory;
      if (activeCat !== 'ALL' && faq.category !== activeCat) {
        return false;
      }
      if (!normalizedQuery) return true;

      const haystack = [faq.question, faq.answer, ...faq.keywords].join(' ').toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [roleScope, role, selectedCategory, faqCategory, normalizedQuery]);

  const featuredArticles = useMemo(
    () =>
      HELP_ARTICLES.filter(
        (a) => a.featured && (roleScope === 'ALL_ROLES' || a.roles.includes(role)),
      ).slice(0, 6),
    [roleScope, role],
  );

  const recentlyUpdatedArticles = useMemo(
    () =>
      HELP_ARTICLES.filter(
        (a) => a.recentlyUpdated && (roleScope === 'ALL_ROLES' || a.roles.includes(role)),
      ),
    [roleScope, role],
  );

  const isFiltering = Boolean(normalizedQuery) || selectedCategory !== 'ALL';

  return (
    <AppShell
      title="Help & Support Center"
      subtitle="Verified ExamGuard guides, troubleshooting runbooks, security documentation, and direct support routing."
    >
      <div className="help-page">
        {/* Hero Search Banner */}
        <section className="help-hero">
          <div className="help-hero-top">
            <div>
              <span className="help-eyebrow">EXAMGUARD KNOWLEDGE &amp; SUPPORT</span>
              <h2>How can we help you?</h2>
              <p>
                Search step-by-step guides tailored for your <strong>{role}</strong> workspace,
                troubleshoot camera or connection issues, or submit a tracked support ticket.
              </p>
            </div>
            <div className="help-hero-actions">
              <Link to="/help/tickets" className="help-btn help-btn-secondary">
                <Ticket size={16} />
                <span>My Support Requests</span>
              </Link>
              {role === 'ADMIN' && (
                <Link to="/admin/support" className="help-btn help-btn-secondary">
                  <Inbox size={16} />
                  <span>Admin Support Inbox</span>
                </Link>
              )}
              {role === 'COD' && (
                <Link to="/cod/academic-quality" className="help-btn help-btn-secondary">
                  <Inbox size={16} />
                  <span>Academic Quality Inbox</span>
                </Link>
              )}
              <button
                type="button"
                className="help-btn help-btn-primary"
                onClick={() => openSupportWith('EXAMGUARD_PLATFORM_SUPPORT')}
              >
                <MessageSquarePlus size={16} />
                <span>Contact Support</span>
              </button>
            </div>
          </div>

          <div className="help-search-bar">
            <Search size={19} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search articles and FAQs (e.g., camera not working, submit examination, assign units, results)..."
              aria-label="Search Help Center"
            />
            {query && (
              <button
                type="button"
                className="help-clear-search"
                onClick={() => setQuery('')}
                aria-label="Clear search"
              >
                <X size={16} />
                <span>Clear</span>
              </button>
            )}
          </div>

          <div className="help-filter-row">
            <div className="help-segmented">
              <button
                type="button"
                className={roleScope === 'MY_ROLE' ? 'is-active' : ''}
                onClick={() => setRoleScope('MY_ROLE')}
              >
                Tailored for {role}
              </button>
              <button
                type="button"
                className={roleScope === 'ALL_ROLES' ? 'is-active' : ''}
                onClick={() => setRoleScope('ALL_ROLES')}
              >
                All Roles &amp; Guides
              </button>
            </div>

            <div className="help-quick-prompts">
              <span>Quick searches:</span>
              {[
                'Why is my camera not working?',
                'What happens if my internet disconnects?',
                'Why are my results unavailable?',
              ].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  className="help-pill-btn"
                  onClick={() => setQuery(sample)}
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* 8 Help Categories */}
        <section className="help-section">
          <div className="help-section-head">
            <div>
              <h3>Browse by Category</h3>
              <p>Select a category to filter guides and FAQs.</p>
            </div>
            {selectedCategory !== 'ALL' && (
              <button
                type="button"
                className="help-btn help-btn-ghost"
                onClick={() => setSelectedCategory('ALL')}
              >
                Show all categories
              </button>
            )}
          </div>

          <div className="help-category-grid">
            {HELP_CATEGORIES.map((cat) => {
              const Icon = CATEGORY_ICONS[cat.iconName] ?? Compass;
              const isSelected = selectedCategory === cat.id;
              const isRoleRelevant = cat.roles.includes(role);
              const count =
                cat.id === 'faqs'
                  ? HELP_FAQS.length
                  : HELP_ARTICLES.filter((a) => a.category === cat.id).length;

              return (
                <button
                  key={cat.id}
                  type="button"
                  className={`help-category-card ${isSelected ? 'is-selected' : ''} ${
                    !isRoleRelevant && roleScope === 'MY_ROLE' ? 'is-muted' : ''
                  }`}
                  onClick={() => {
                    if (!isRoleRelevant && roleScope === 'MY_ROLE') {
                      setRoleScope('ALL_ROLES');
                    }
                    setSelectedCategory(isSelected ? 'ALL' : cat.id);
                  }}
                >
                  <div className="help-category-card-top">
                    <span className="help-category-icon">
                      <Icon size={20} />
                    </span>
                    <span className="help-count-badge">
                      {count} {cat.id === 'faqs' ? 'FAQs' : count === 1 ? 'guide' : 'guides'}
                    </span>
                  </div>
                  <h4>{cat.title}</h4>
                  <p>{cat.description}</p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Active Search / Category Filtered Results */}
        {isFiltering && (
          <section className="help-section help-results-box">
            <div className="help-section-head">
              <div>
                <h3>
                  {normalizedQuery
                    ? `Search results for "${query.trim()}"`
                    : `Category: ${
                        HELP_CATEGORIES.find((c) => c.id === selectedCategory)?.title ?? ''
                      }`}
                </h3>
                <p>
                  {visibleArticles.length} matching article{visibleArticles.length === 1 ? '' : 's'}{' '}
                  and {visibleFaqs.length} matching FAQ{visibleFaqs.length === 1 ? '' : 's'}
                </p>
              </div>
              <button
                type="button"
                className="help-btn help-btn-secondary"
                onClick={() => {
                  setQuery('');
                  setSelectedCategory('ALL');
                }}
              >
                <X size={15} />
                <span>Reset Search &amp; Filters</span>
              </button>
            </div>

            {visibleArticles.length === 0 && visibleFaqs.length === 0 ? (
              <div className="help-empty-card">
                <Search size={28} />
                <h4>No exact matches found</h4>
                <p>
                  Try simpler keywords (such as <strong>camera</strong>, <strong>submit</strong>,{' '}
                  <strong>results</strong>, or <strong>assign</strong>), switch to{' '}
                  <strong>All Roles &amp; Guides</strong>, or open a support ticket.
                </p>
                <div className="help-empty-suggestions">
                  {HELP_ARTICLES.slice(0, 3).map((sug) => (
                    <Link
                      key={sug.slug}
                      to={`/help/articles/${sug.slug}`}
                      className="help-pill-btn"
                    >
                      {sug.title}
                    </Link>
                  ))}
                </div>
                <button
                  type="button"
                  className="help-btn help-btn-primary"
                  onClick={() =>
                    openSupportWith('EXAMGUARD_PLATFORM_SUPPORT', undefined, query.trim())
                  }
                >
                  <LifeBuoy size={16} />
                  <span>Ask Support Directly</span>
                </button>
              </div>
            ) : (
              <>
                {visibleArticles.length > 0 && (
                  <div className="help-article-grid">
                    {visibleArticles.map((article) => (
                      <Link
                        key={article.slug}
                        to={`/help/articles/${article.slug}`}
                        className="help-article-card"
                      >
                        <div className="help-article-card-top">
                          <span className="help-category-pill">
                            {HELP_CATEGORIES.find((c) => c.id === article.category)?.title}
                          </span>
                          <small>Updated {article.lastUpdated}</small>
                        </div>
                        <h4>{article.title}</h4>
                        <p>{article.description}</p>
                        <span className="help-read-link">
                          Read guide <ArrowRight size={14} />
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {/* Frequently Accessed & Recently Updated Articles */}
        {!isFiltering && (
          <>
            <section className="help-section">
              <div className="help-section-head">
                <div>
                  <h3>Frequently Accessed Guides</h3>
                  <p>Essential workflows for your {role.toLowerCase()} workspace.</p>
                </div>
              </div>
              <div className="help-article-grid">
                {featuredArticles.map((article) => (
                  <Link
                    key={article.slug}
                    to={`/help/articles/${article.slug}`}
                    className="help-article-card"
                  >
                    <div className="help-article-card-top">
                      <span className="help-category-pill">
                        {HELP_CATEGORIES.find((c) => c.id === article.category)?.title}
                      </span>
                      <small>{article.roles.join(' · ')}</small>
                    </div>
                    <h4>{article.title}</h4>
                    <p>{article.description}</p>
                    <span className="help-read-link">
                      Open guide <ArrowRight size={14} />
                    </span>
                  </Link>
                ))}
              </div>
            </section>

            {recentlyUpdatedArticles.length > 0 && (
              <section className="help-section">
                <div className="help-section-head">
                  <div>
                    <h3>Recently Updated Articles</h3>
                    <p>Latest verified guidance across examination and administration workflows.</p>
                  </div>
                </div>
                <div className="help-updated-strip">
                  {recentlyUpdatedArticles.map((article) => (
                    <Link
                      key={article.slug}
                      to={`/help/articles/${article.slug}`}
                      className="help-updated-item"
                    >
                      <FileText size={17} />
                      <div>
                        <strong>{article.title}</strong>
                        <small>
                          <Clock size={12} /> Updated {article.lastUpdated}
                        </small>
                      </div>
                      <ArrowRight size={15} />
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        {/* Expandable & Collapsible FAQs */}
        <section className="help-section" id="faqs">
          <div className="help-section-head">
            <div>
              <h3>Frequently Asked Questions</h3>
              <p>Expand any question for immediate answers, related guides, and support links.</p>
            </div>
            {selectedCategory === 'ALL' && (
              <div className="help-faq-filters">
                {(
                  [
                    ['ALL', 'All FAQs'],
                    ['student-guide', 'Students'],
                    ['lecturer-guide', 'Lecturers'],
                    ['cod-guide', 'COD'],
                    ['technical-support', 'Technical'],
                    ['security-privacy', 'Security'],
                  ] as Array<[HelpCategoryId | 'ALL', string]>
                ).map(([catKey, label]) => (
                  <button
                    key={catKey}
                    type="button"
                    className={`help-pill-btn ${faqCategory === catKey ? 'is-active' : ''}`}
                    onClick={() => setFaqCategory(catKey)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="help-faq-list">
            {visibleFaqs.map((faq) => {
              const expanded = Boolean(openFaqIds[faq.id]);
              const vote = faqVotes[faq.id];
              return (
                <div key={faq.id} className={`help-faq-item ${expanded ? 'is-open' : ''}`}>
                  <button
                    type="button"
                    className="help-faq-trigger"
                    aria-expanded={expanded}
                    onClick={() =>
                      setOpenFaqIds((prev) => ({ ...prev, [faq.id]: !prev[faq.id] }))
                    }
                  >
                    <span>{faq.question}</span>
                    <ChevronDown size={18} className={expanded ? 'is-rotated' : ''} />
                  </button>

                  {expanded && (
                    <div className="help-faq-body">
                      <p>{faq.answer}</p>

                      {faq.relatedArticleSlugs.length > 0 && (
                        <div className="help-faq-related">
                          <span>Related articles:</span>
                          {faq.relatedArticleSlugs.map((slug) => {
                            const rel = HELP_ARTICLES.find((a) => a.slug === slug);
                            if (!rel) return null;
                            return (
                              <Link key={slug} to={`/help/articles/${slug}`}>
                                {rel.title}
                              </Link>
                            );
                          })}
                        </div>
                      )}

                      <div className="help-faq-footer">
                        <div className="help-helpful-controls">
                          <span>Was this helpful?</span>
                          <button
                            type="button"
                            className={`help-vote-btn ${vote === 'up' ? 'is-voted' : ''}`}
                            onClick={() => recordFaqVote(faq.id, 'up')}
                          >
                            <ThumbsUp size={14} />
                            <span>Yes</span>
                          </button>
                          <button
                            type="button"
                            className={`help-vote-btn ${vote === 'down' ? 'is-voted' : ''}`}
                            onClick={() => recordFaqVote(faq.id, 'down')}
                          >
                            <ThumbsDown size={14} />
                            <span>No</span>
                          </button>
                          {vote && <small>Thank you for your feedback.</small>}
                        </div>

                        <button
                          type="button"
                          className="help-link-btn"
                          onClick={() =>
                            openSupportWith(
                              faq.supportDestination ?? 'EXAMGUARD_PLATFORM_SUPPORT',
                              faq.supportCategory,
                              faq.question,
                            )
                          }
                        >
                          Still need help? Contact Support →
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Technical Troubleshooting & Security/Privacy Quick Strips */}
        {!isFiltering && (
          <div className="help-dual-columns">
            <section className="help-panel-card">
              <div className="help-panel-card-head">
                <Wrench size={19} />
                <h3>Technical Troubleshooting</h3>
              </div>
              <p>Fast runbooks for hardware, browser, network, and submission issues.</p>
              <ul className="help-compact-links">
                {HELP_ARTICLES.filter((a) => a.category === 'technical-support').map((a) => (
                  <li key={a.slug}>
                    <Link to={`/help/articles/${a.slug}`}>
                      <span>{a.title}</span>
                      <ArrowRight size={14} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>

            <section className="help-panel-card">
              <div className="help-panel-card-head">
                <Lock size={19} />
                <h3>Security &amp; Privacy</h3>
              </div>
              <p>Verified details on encryption, proctoring privacy, and access controls.</p>
              <ul className="help-compact-links">
                {HELP_ARTICLES.filter((a) => a.category === 'security-privacy').map((a) => (
                  <li key={a.slug}>
                    <Link to={`/help/articles/${a.slug}`}>
                      <span>{a.title}</span>
                      <ArrowRight size={14} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}

        {/* Separated Contact Support Entry Banner */}
        <section className="help-contact-banner">
          <div className="help-contact-banner-intro">
            <span className="help-eyebrow">DIRECT SUPPORT CHANNELS</span>
            <h3>Need personalized assistance or formal academic review?</h3>
            <p>
              ExamGuard separates technical platform troubleshooting from institutional academic
              governance so your request reaches the right team immediately.
            </p>
          </div>

          <div className="help-contact-channels">
            <div className="help-channel-card">
              <div className="help-channel-head">
                <Wrench size={20} />
                <div>
                  <h4>ExamGuard Platform Support</h4>
                  <small>Technical &amp; System Support</small>
                </div>
              </div>
              <p>
                Login or account access, webcam/microphone detection, examination interruptions,
                submission errors, and platform bugs.
              </p>
              <button
                type="button"
                className="help-btn help-btn-primary"
                onClick={() => openSupportWith('EXAMGUARD_PLATFORM_SUPPORT')}
              >
                Open Platform Support Ticket
              </button>
            </div>

            <div className="help-channel-card">
              <div className="help-channel-head">
                <GraduationCap size={20} />
                <div>
                  <h4>Academic Quality at MUST</h4>
                  <small>Academic Governance &amp; Fairness</small>
                </div>
              </div>
              <p>
                Marking disputes, examination fairness concerns, lecturer conduct reports,
                academic procedure complaints, and institutional feedback.
              </p>
              <button
                type="button"
                className="help-btn help-btn-secondary"
                onClick={() => openSupportWith('ACADEMIC_QUALITY_MUST')}
              >
                Submit Academic Quality Report
              </button>
            </div>
          </div>
        </section>
      </div>

      <ContactSupportModal
        open={supportModalOpen}
        onClose={() => setSupportModalOpen(false)}
        initialDestination={modalDestination}
        initialCategory={modalCategory}
        initialSubject={modalSubject}
      />
    </AppShell>
  );
}
