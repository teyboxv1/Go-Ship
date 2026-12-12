/* T-EFFECT-1 (C1 checkpoint B): one small app with every operation effect. Tests only. */
import { bp, entity, f, op, rule, spec, type Sample } from './test-fixture-helpers';

export const workshop: Sample = {
  name: 'workshop',
  blueprint: bp(
    'Members plan tasks in their projects; reviewers review them; invoices bill work.',
    [
      'Sign in to manage your projects and tasks',
      'Send a task for review',
      'Bill a project with an invoice and its lines',
    ],
  ),
  spec: spec(
    [
      entity('Project', [f('name', 'string')]),
      entity('Task', [
        f('project', 'Project id'),
        f('title', 'string'),
        f('status', 'enum(todo|review|done)'),
      ]),
      entity('Review', [f('task', 'Task id'), f('verdict', 'string')]),
      entity('Invoice', [f('project', 'Project id'), f('total', 'number'), f('note', 'string')]),
      entity('InvoiceLine', [f('invoice', 'Invoice id'), f('amount', 'number')]),
      entity('Seat', [f('project', 'Project id'), f('left', 'integer')]),
      // C3-C1 (E1): taking a seat records who took which seat; Seat.left counts what is left.
      entity('SeatTaking', [f('seat', 'Seat id')]),
    ],
    ['Member', 'Reviewer'],
    [
      rule('R1', 'Review', 'A task sent for review gets a review row and moves to review'),
      rule('R2', 'Seats', 'Two members cannot take the last seat'),
      rule('R3', 'Done', 'Only a reviewed task can be completed'),
    ],
  ),
  draft: {
    operations: [
      op('listTasks', 'query', 'authenticated', 'Task', 'Member', '', 'none', 'read'),
      op(
        'createTask',
        'command',
        'authenticated',
        'Task, Project',
        'Member',
        'project, title',
        'none',
        'create',
      ),
      op('renameTask', 'command', 'authenticated', 'Task', 'Member', 'title', 'none', 'update'),
      op('removeTask', 'command', 'authenticated', 'Task', 'Member', '', 'none', 'delete'),
      op('completeTask', 'command', 'authenticated', 'Task', 'Member', '', 'none', 'transition'),
      // Create with a secondary state change (the assignReviewer shape).
      op(
        'submitReview',
        'command',
        'authenticated',
        'Review, Task',
        'Member',
        'task, verdict',
        'none',
        'create',
      ),
      // Nested create and multi-entity transaction: the invoice with its lines, in one transaction.
      op(
        'createInvoice',
        'command',
        'authenticated',
        'Invoice, Project',
        'Member',
        'project, note, lines (amount)',
        'none',
        'create',
      ),
      // Server-controlled field: the server must set Invoice.total (no default) → never a direct insert.
      op(
        'openInvoice',
        'command',
        'authenticated',
        'Invoice, Project',
        'Member',
        'project, note',
        'none',
        'create',
      ),
      // C3-C1 (E1): taking a seat creates a SeatTaking (the member set by the server, never the
      // input); Seat.left is taken under the seat lock. Held: members may not read seats, so the
      // link to one cannot be checked (linked-row-unreadable).
      op(
        'takeSeat',
        'command',
        'authenticated',
        'SeatTaking, Seat',
        'Member',
        'seat',
        'lock:Seat',
        'create',
      ),
      // No declared effect: a draft stored before checkpoint B.
      op('frobTask', 'command', 'authenticated', 'Task', 'Member', 'title'),
    ],
    invariants: [
      {
        rule: 'R1',
        statement: 'Review moves the task',
        enforcement: 'transaction',
        location: 'submitReview',
      },
      { rule: 'R2', statement: 'Last seat once', enforcement: 'transaction', location: 'takeSeat' },
      // Critical precondition, enforced by server logic in the operation.
      {
        rule: 'R3',
        statement: 'Reviewed before done',
        enforcement: 'service',
        location: 'renameTask',
      },
    ],
    stateMachines: [
      'Task.status: todo>review by Member via submitReview; review>done by Member via completeTask',
    ],
    queryPatterns: ['Task: filter project,status; sort title; by listTasks'],
    ownership: [
      'Project: member',
      'Task: via Project',
      'Review: via Task',
      'Invoice: via Project',
      'InvoiceLine: via Invoice',
      'Seat: via Project',
      'SeatTaking: member',
    ],
    checks: [],
    derived: [],
  },
};
