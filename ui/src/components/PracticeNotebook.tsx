import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type {
  PracticeNote,
  PracticeNotePatch,
  PracticeNoteTag,
  PracticeNoteTarget,
  PracticeNotesStore,
} from '../lib/practiceNotes';
import {
  PRACTICE_NOTE_MAX_TEXT,
  PRACTICE_NOTE_TAGS,
  practiceNoteId,
  practiceNotesFileName,
  serializePracticeNotes,
} from '../lib/practiceNotes';
import { clockLabel, kindLabel } from '../lib/format';
import { EmptyNote } from './Feedback';
import { FileIcon } from './Icons';
import './PracticeNotebook.css';

type NotebookFilter = 'all' | 'bookmark' | PracticeNoteTag;

export interface PracticeNotebookProps {
  store: PracticeNotesStore;
  matchId: string | null;
  matchName: string | null;
  player: string | null;
  currentRound: number | null;
  selectedSourceIndex: number | null;
  onOpenNote: (note: PracticeNote) => void;
}

function downloadPracticeNotes(notes: PracticeNote[]) {
  const blob = new Blob([serializePracticeNotes(notes)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = practiceNotesFileName();
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function noteHeadline(note: PracticeNote): string {
  const base = note.kind ? kindLabel(note.kind) : `Source event #${note.sourceIndex}`;
  if (note.actor && note.victim) return `${base}: ${note.actor} to ${note.victim}`;
  if (note.actor) return `${base}: ${note.actor}`;
  if (note.victim) return `${base}: ${note.victim}`;
  return base;
}

function filterOptions(matchNotes: PracticeNote[]) {
  return [
    { id: 'all' as const, label: 'All', count: matchNotes.length },
    {
      id: 'bookmark' as const,
      label: 'Bookmarks',
      count: matchNotes.filter((note) => note.bookmarked).length,
    },
    ...PRACTICE_NOTE_TAGS.map((tag) => ({
      id: tag,
      label: tag.charAt(0).toUpperCase() + tag.slice(1),
      count: matchNotes.filter((note) => note.tags.includes(tag)).length,
    })),
  ];
}

export function PracticeNotebook({
  store,
  matchId,
  matchName,
  player,
  currentRound,
  selectedSourceIndex,
  onOpenNote,
}: PracticeNotebookProps) {
  const [filter, setFilter] = useState<NotebookFilter>('all');
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  const matchNotes = useMemo(() => {
    if (!matchId) return [];
    return store.notes
      .filter((note) => note.matchId === matchId)
      .sort(
        (left, right) =>
          Number(right.bookmarked) - Number(left.bookmarked) ||
          right.updatedAt.localeCompare(left.updatedAt) ||
          right.round - left.round ||
          right.sourceIndex - left.sourceIndex,
      );
  }, [store.notes, matchId]);

  const filters = useMemo(() => filterOptions(matchNotes), [matchNotes]);

  const visibleNotes =
    filter === 'all'
      ? matchNotes
      : filter === 'bookmark'
        ? matchNotes.filter((note) => note.bookmarked)
        : matchNotes.filter((note) => note.tags.includes(filter));

  return (
    <section className="panel practice-notebook" aria-labelledby="practice-notebook-heading">
      <header className="panel__head panel__head--spread">
        <div>
          <p className="eyebrow">Local practice</p>
          <h2 id="practice-notebook-heading">Practice notebook</h2>
        </div>
        <div className="practice-notebook__head-actions">
          <span className="chip">{matchNotes.length} in this match</span>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => downloadPracticeNotes(store.notes)}
            disabled={store.notes.length === 0}
          >
            Export JSON
          </button>
        </div>
      </header>

      <p className="panel__hint">
        Notes are tied to the match, round, published source event and POV player.
        {player ? ` Current POV: ${player}.` : ' No POV player is selected.'}
        {matchName ? ` Match: ${matchName}.` : ''} Export includes every match saved in this
        browser. The kill feed cannot verify intent, so record a decision hypothesis or practice
        action instead.
      </p>

      {store.storageError ? (
        <p className="practice-notebook__storage" role="status">
          {store.storageError}
        </p>
      ) : null}

      {!matchId ? (
        <EmptyNote icon={<FileIcon />} title="No match selected">
          Decode a match, then select a source event to add a local practice note.
        </EmptyNote>
      ) : matchNotes.length === 0 ? (
        <EmptyNote icon={<FileIcon />} title="No practice notes for this match">
          In Event detail, bookmark a source event or add a short note with one of the practice
          tags. Notes never attach to events that lack a published source index.
        </EmptyNote>
      ) : (
        <>
          <div className="practice-notebook__filters" role="group" aria-label="Filter practice notes">
            {filters.map((option) => (
              <button
                key={option.id}
                type="button"
                className={`practice-filter${filter === option.id ? ' is-active' : ''}`}
                aria-pressed={filter === option.id}
                onClick={() => setFilter(option.id)}
              >
                {option.label}
                <span className="practice-filter__count">{option.count}</span>
              </button>
            ))}
          </div>

          {visibleNotes.length === 0 ? (
            <p className="panel__muted">No notes match this filter.</p>
          ) : (
            <ul className="practice-note-list">
              {visibleNotes.map((note) => {
                const isCurrent =
                  currentRound !== null &&
                  selectedSourceIndex !== null &&
                  note.round === currentRound &&
                  note.sourceIndex === selectedSourceIndex;
                const isCurrentPlayer = player !== null && note.player === player;
                return (
                  <li key={note.id}>
                    <article
                      className={`practice-note${note.bookmarked ? ' practice-note--bookmarked' : ''}${
                        isCurrent ? ' is-current' : ''
                      }`}
                      aria-label={`Practice note for round ${note.round}, ${note.player}, source event ${note.sourceIndex}`}
                    >
                      <div className="practice-note__head">
                        <span className="practice-note__where">
                          R{note.round} {'\u00b7'} {clockLabel(note.clock, null)}
                        </span>
                        <span
                          className={`practice-note__player${isCurrentPlayer ? ' is-current' : ''}`}
                          title="POV player for this note"
                        >
                          {note.player}
                        </span>
                      </div>
                      <h3 className="practice-note__title">{noteHeadline(note)}</h3>
                      {note.text ? <p className="practice-note__text">{note.text}</p> : null}
                      <div className="practice-note__meta">
                        {note.bookmarked ? (
                          <span className="practice-note__flag">bookmarked</span>
                        ) : null}
                        {isCurrent ? <span className="practice-note__flag">viewing now</span> : null}
                        {note.tags.length ? (
                          <ul className="practice-note__tags" aria-label="Practice tags">
                            {note.tags.map((tag) => (
                              <li key={tag} className="practice-note__tag">
                                {tag}
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                      <div className="practice-note__actions">
                        <button type="button" className="link-btn" onClick={() => onOpenNote(note)}>
                          Open event
                        </button>
                        <button
                          type="button"
                          className="link-btn"
                          aria-pressed={note.bookmarked}
                          onClick={() => store.updateNote(note, { bookmarked: !note.bookmarked })}
                        >
                          {note.bookmarked ? 'Remove bookmark' : 'Bookmark'}
                        </button>
                        {pendingDelete === note.id ? (
                          <>
                            <button
                              type="button"
                              className="link-btn practice-note__danger"
                              onClick={() => {
                                store.deleteNote(note);
                                setPendingDelete(null);
                              }}
                            >
                              Confirm delete
                            </button>
                            <button
                              type="button"
                              className="link-btn"
                              onClick={() => setPendingDelete(null)}
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="link-btn practice-note__danger"
                            onClick={() => setPendingDelete(note.id)}
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </article>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

export interface EventNoteEditorProps {
  target: PracticeNoteTarget | null;
  unavailableReason: string | null;
  note: PracticeNote | null;
  onSave: (target: PracticeNoteTarget, patch: PracticeNotePatch) => void;
  onDelete: (target: PracticeNoteTarget) => void;
}

interface NoteDraft {
  text: string;
  tags: PracticeNoteTag[];
}

export function EventNoteEditor({
  target,
  unavailableReason,
  note,
  onSave,
  onDelete,
}: EventNoteEditorProps) {
  const textareaId = useId();
  const hintId = useId();
  const [draft, setDraft] = useState<NoteDraft>(() => ({
    text: note?.text ?? '',
    tags: note?.tags ?? [],
  }));
  const [status, setStatus] = useState<string | null>(null);
  const targetId = target ? practiceNoteId(target) : null;
  const lastTargetId = useRef(targetId);

  useEffect(() => {
    if (targetId === lastTargetId.current) return;
    lastTargetId.current = targetId;
    setDraft({ text: note?.text ?? '', tags: note?.tags ?? [] });
    setStatus(null);
  }, [targetId, note]);

  if (!target) {
    return (
      <div className="practice-editor practice-editor--unavailable">
        <div className="practice-editor__head">
          <div>
            <p className="eyebrow">Practice cue</p>
            <h3>This event</h3>
          </div>
        </div>
        <p className="practice-editor__unavailable" role="status">
          {unavailableReason ??
            'This event does not have a stable match, round and source-index identity, so a note cannot be attached.'}
        </p>
      </div>
    );
  }

  const bookmarked = note?.bookmarked ?? false;

  const toggleTag = (tag: PracticeNoteTag) => {
    setDraft((previous) => ({
      ...previous,
      tags: previous.tags.includes(tag)
        ? previous.tags.filter((entry) => entry !== tag)
        : [...previous.tags, tag],
    }));
  };

  const handleSave = () => {
    const willClear = draft.text.trim().length === 0 && draft.tags.length === 0 && !bookmarked;
    onSave(target, { text: draft.text, tags: draft.tags });
    setStatus(
      willClear ? (note ? 'Empty note removed.' : 'Nothing to save yet.') : 'Practice note saved.',
    );
  };

  const handleBookmark = () => {
    onSave(target, { bookmarked: !bookmarked });
    setStatus(bookmarked ? 'Bookmark removed.' : 'Bookmarked this event.');
  };

  const handleDelete = () => {
    onDelete(target);
    setDraft({ text: '', tags: [] });
    setStatus('Practice note deleted.');
  };

  return (
    <div className="practice-editor">
      <div className="practice-editor__head">
        <div>
          <p className="eyebrow">Practice cue</p>
          <h3>This event</h3>
        </div>
        <button
          type="button"
          className={`btn btn--ghost practice-editor__bookmark${
            bookmarked ? ' is-active' : ''
          }`}
          aria-pressed={bookmarked}
          onClick={handleBookmark}
        >
          {bookmarked ? 'Bookmarked' : 'Bookmark'}
        </button>
      </div>

      <form
        className="practice-editor__form"
        onSubmit={(formEvent) => {
          formEvent.preventDefault();
          handleSave();
        }}
      >
        <label className="field-label practice-editor__label" htmlFor={textareaId}>
          Practice note
        </label>
        <textarea
          id={textareaId}
          className="practice-editor__textarea"
          value={draft.text}
          maxLength={PRACTICE_NOTE_MAX_TEXT}
          rows={3}
          aria-describedby={hintId}
          placeholder="What will you test, hold or repeat from this event?"
          onChange={(changeEvent) =>
            setDraft((previous) => ({ ...previous, text: changeEvent.target.value }))
          }
        />
        <div className="practice-editor__meta">
          <span>
            {draft.text.length}/{PRACTICE_NOTE_MAX_TEXT} characters
          </span>
          <span>Tags</span>
        </div>
        <div className="practice-editor__tags" role="group" aria-label="Practice note tags">
          {PRACTICE_NOTE_TAGS.map((tag) => (
            <button
              key={tag}
              type="button"
              className={`practice-tag${draft.tags.includes(tag) ? ' is-active' : ''}`}
              aria-pressed={draft.tags.includes(tag)}
              onClick={() => toggleTag(tag)}
            >
              {tag}
            </button>
          ))}
        </div>
        <div className="practice-editor__actions">
          <button type="submit" className="btn btn--primary">
            Save note
          </button>
          {note ? (
            <button type="button" className="btn btn--ghost" onClick={handleDelete}>
              Delete note
            </button>
          ) : null}
          {status ? (
            <span className="practice-editor__status" role="status">
              {status}
            </span>
          ) : null}
        </div>
      </form>

      <p className="practice-editor__hint" id={hintId}>
        Saved in this browser against match, round, source event and POV player. If local storage is
        unavailable, notes last only for this session.
      </p>
    </div>
  );
}
