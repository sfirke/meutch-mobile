import type { CircleDetail } from './circles';

export type MembershipStatus =
  'admin' | 'member' | 'pending' | 'can_join' | 'can_request' | 'none';

export type MembershipAction = 'join' | 'request' | 'cancel' | 'leave';

export type Membership = {
  status: MembershipStatus;
  label: string;
  note: string | null;
  action: MembershipAction | null;
  actionLabel: string | null;
};

/** Which membership state the detail screen shows, and which write it offers. */
export function describeMembership(circle: CircleDetail): Membership {
  if (circle.is_member && circle.is_admin) {
    return {
      status: 'admin',
      label: "You're an admin",
      note: null,
      action: 'leave',
      actionLabel: 'Leave circle',
    };
  }

  if (circle.is_member) {
    return {
      status: 'member',
      label: "You're a member",
      note: null,
      action: 'leave',
      actionLabel: 'Leave circle',
    };
  }

  if (circle.has_pending_join_request) {
    return {
      status: 'pending',
      label: 'Request pending',
      note: 'An admin still has to approve it.',
      action: 'cancel',
      actionLabel: 'Cancel request',
    };
  }

  if (circle.circle_type === 'open') {
    return {
      status: 'can_join',
      label: 'Open circle',
      note: 'Anyone can join, and members share items right away.',
      action: 'join',
      actionLabel: 'Join circle',
    };
  }

  // A signed-in non-member who has a secret circle's link sees its detail
  // (without members) and may ask to join; an admin approves every request.
  if (circle.circle_type === 'secret') {
    return {
      status: 'can_request',
      label: 'Secret circle',
      note: 'An admin reviews every join request.',
      action: 'request',
      actionLabel: 'Request to join',
    };
  }

  if (circle.circle_type === 'closed' || circle.requires_join_approval) {
    return {
      status: 'can_request',
      label: 'Closed circle',
      note: 'An admin reviews every join request.',
      action: 'request',
      actionLabel: 'Request to join',
    };
  }

  // Only an unknown circle_type that does not require approval reaches here.
  return {
    status: 'none',
    label: 'Not a member',
    note: null,
    action: null,
    actionLabel: null,
  };
}
