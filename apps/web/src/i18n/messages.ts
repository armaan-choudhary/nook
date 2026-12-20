import type { ApiErrorCode } from "@/contracts/api";

export type Locale = "en";

export interface MessageCatalogue {
  app: {
    name: string;
    tagline: string;
    loading: string;
    retry: string;
    close: string;
    cancel: string;
    save: string;
    saving: string;
    configErrorTitle: string;
    skipToSceneList: string;
  };
  auth: {
    signInTitle: string;
    signInSubtitle: string;
    signInAction: string;
    signOutAction: string;
    devAccountLabel: string;
    displayNameLabel: string;
    editProfile: string;
    saveProfile: string;
  };
  tree: {
    ownerHeading: string;
    myTreeTab: string;
    emptyOwnerHint: string;
    createTreeAction: string;
    shareTreeAction: string;
    ornamentCount: string;
    ornamentCountOne: string;
    ornamentCountZero: string;
    listHeading: string;
    giftsHeading: string;
    createExchangeAction: string;
    noExchangesYet: string;
  };
  share: {
    title: string;
    description: string;
    copyLink: string;
    copied: string;
    nativeShare: string;
    rotateLink: string;
    revokeLink: string;
    revokedNotice: string;
    expiresNotice: string;
  };
  wish: {
    guestHeading: string;
    guestSubtitle: string;
    guestClosed: string;
    invalidLinkTitle: string;
    invalidLinkBody: string;
    goHome: string;
    addWishAction: string;
    pickOrnament: string;
    wishTextLabel: string;
    wishTextPlaceholder: string;
    anonymousToggle: string;
    senderNameLabel: string;
    senderNamePlaceholder: string;
    releaseNotice: string;
    previewAction: string;
    backToEdit: string;
    confirmHang: string;
    hanging: string;
    hungSuccessTitle: string;
    hungSuccessBody: string;
    hangAnotherWish: string;
    rateLimitCountdown: string;
    retryInSeconds: string;
    createOwnTree: string;
    sealedBadge: string;
    revealableBadge: string;
    openedBadge: string;
    sealedUntil: string;
    openWishAction: string;
    removeOrnamentAction: string;
    removeConfirm: string;
    anonymousSender: string;
  };
  wishMedia: {
    sectionTitle: string;
    sectionHint: string;
    addPhoto: string;
    addVoiceNote: string;
    addDoodle: string;
    photoLabel: string;
    photoLetterCaption: string;
    photoConfirmTitle: string;
    photoConfirmHint: string;
    photoAttach: string;
    photoChooseAnother: string;
    photoCancel: string;
    photoCompressing: string;
    photoCompressedNote: string;
    photoCompressFailed: string;
    voiceNoteLabel: string;
    voiceNoteLetterCaption: string;
    doodleLabel: string;
    doodleLetterCaption: string;
    removeAttachment: string;
    sealedIncludes: string;
    attachmentsHeading: string;
    attachmentsUnavailable: string;
    attachmentsLoading: string;
    openPreview: string;
    closePreview: string;
    uploadingStatus: string;
    textStillWorksHint: string;
    svgRejected: string;
    unsupportedType: string;
    fileTooLarge: string;
    tooManyAttachments: string;
    durationTooLong: string;
    doodleTitle: string;
    doodleHint: string;
    doodleColorLabel: string;
    doodleSizeLabel: string;
    doodleUndo: string;
    doodleClear: string;
    doodleSave: string;
    doodleCancel: string;
    doodleEmpty: string;
    voiceTitle: string;
    voiceHint: string;
    voiceTextAlternative: string;
    voiceStart: string;
    voiceStop: string;
    voiceReRecord: string;
    voiceSave: string;
    voiceCancel: string;
    voiceUnsupported: string;
    voicePermissionDenied: string;
    voiceRecordingLabel: string;
    voiceNoAutoplay: string;
    previewLabel: string;
  };
  exchange: {
    createTitle: string;
    nameLabel: string;
    budgetLabel: string;
    currencyLabel: string;
    timeZoneLabel: string;
    joinUntilLabel: string;
    revealAtLabel: string;
    createAction: string;
    previewTitle: string;
    joinDisplayNameLabel: string;
    joinAction: string;
    signInToJoin: string;
    joinClosed: string;
    rosterHeading: string;
    wishlistHeading: string;
    ideasLabel: string;
    dislikesLabel: string;
    cityLabel: string;
    saveWishlist: string;
    rulesHeading: string;
    addExclusion: string;
    saveRules: string;
    inviteHeading: string;
    drawAction: string;
    drawImpossible: string;
    assignmentHeading: string;
    needsReviewBanner: string;
    lockAction: string;
    lockedBadge: string;
    purchaseAction: string;
    purchasedBadge: string;
    pausedBanner: string;
    leaveAction: string;
    leaveConfirm: string;
    endAction: string;
    endConfirm: string;
    revealHeading: string;
    revealPending: string;
    giverLabel: string;
  };
  art: {
    treeSpruce: string;
    environmentTwilight: string;
    topperStar: string;
    ornamentPenguin: string;
    ornamentGingerbread: string;
    ornamentMushroom: string;
    ornamentHeart: string;
    ornamentCocoa: string;
    ornamentBauble: string;
    ornamentFox: string;
    ornamentSnowman: string;
    giftCranberry: string;
    giftFrost: string;
    giftPine: string;
    giftLilac: string;
    giftKraft: string;
    giftCranberryOpen: string;
    ornamentMitten: string;
    ornamentSleepyMoon: string;
    ornamentCandyCane: string;
    ornamentBell: string;
    moon: string;
    mailbox: string;
    lantern: string;
    sleepingCat: string;
    awakeCat: string;
    fence: string;
    cardinal: string;
    holly: string;
  };
  errors: Record<ApiErrorCode, string>;
}

const EN_MESSAGES: MessageCatalogue = {
  app: {
    name: "Nook",
    tagline: "A quiet Christmas tree decorated by the people who matter to you.",
    loading: "Loading your winter clearing…",
    retry: "Try again",
    close: "Close",
    cancel: "Cancel",
    save: "Save",
    saving: "Saving…",
    configErrorTitle: "Configuration required",
    skipToSceneList: "Jump to accessible list of ornaments and gifts",
  },
  auth: {
    signInTitle: "Welcome to Nook",
    signInSubtitle: "Sign in once this season to grow your personal tree or join a Secret Santa exchange.",
    signInAction: "Sign in",
    signOutAction: "Sign out",
    devAccountLabel: "Development account",
    displayNameLabel: "Your display name",
    editProfile: "Edit profile",
    saveProfile: "Save name",
  },
  tree: {
    ownerHeading: "{name}’s Tree",
    myTreeTab: "My tree",
    emptyOwnerHint: "Share your tree link so friends can hang their first sealed wish.",
    createTreeAction: "Grow my seasonal tree",
    shareTreeAction: "Share tree",
    ornamentCount: "{count} wishes",
    ornamentCountOne: "1 wish",
    ornamentCountZero: "No wishes yet",
    listHeading: "View wishes",
    giftsHeading: "Secret Santa",
    createExchangeAction: "New Secret Santa",
    noExchangesYet: "No Secret Santa exchanges yet. Create one or open an invite link from a friend.",
  },
  share: {
    title: "Invite friends to your tree",
    description: "Anyone with this link can hang a sealed wish without creating an account. They will never see your Secret Santa groups.",
    copyLink: "Copy link",
    copied: "Link copied",
    nativeShare: "Share…",
    rotateLink: "Rotate link",
    revokeLink: "Disable link",
    revokedNotice: "Sharing is currently disabled. Rotate or create a new link anytime.",
    expiresNotice: "Expires {date}",
  },
  wish: {
    guestHeading: "{name}’s Tree",
    guestSubtitle: "Choose a handmade ornament and leave a wish. It stays sealed until {revealAt}.",
    guestClosed: "This tree is no longer accepting new wishes for this season.",
    invalidLinkTitle: "This invitation isn’t active",
    invalidLinkBody: "The link may have expired or been rotated by the owner.",
    goHome: "Go to Nook",
    addWishAction: "Hang a wish",
    pickOrnament: "Pick an ornament",
    wishTextLabel: "Your wish",
    wishTextPlaceholder: "Something I've always wanted to tell you...",
    anonymousToggle: "Send anonymously",
    senderNameLabel: "Your name",
    senderNamePlaceholder: "How should they know it’s from you?",
    releaseNotice: "Only {name} can read this message, starting {revealAt}.",
    previewAction: "Preview wish",
    backToEdit: "Edit wish",
    confirmHang: "Hang on tree",
    hanging: "Hanging ornament…",
    hungSuccessTitle: "Your wish is hanging on {name}’s tree!",
    hungSuccessBody: "Your wish is safely sealed until Christmas.",
    hangAnotherWish: "Hang another wish",
    rateLimitCountdown: "Too many wishes right now. You can retry in {seconds}s.",
    retryInSeconds: "Retry in {seconds}s",
    createOwnTree: "Create my own Nook",
    sealedBadge: "Sealed",
    revealableBadge: "Ready to open",
    openedBadge: "Opened",
    sealedUntil: "Opens in {countdown} ({revealAt})",
    openWishAction: "Open wish",
    removeOrnamentAction: "Remove without opening",
    removeConfirm: "Remove this ornament from your tree? Its sealed note will be discarded.",
    anonymousSender: "An anonymous friend",
  },
  wishMedia: {
    sectionTitle: "Optional keepsakes",
    sectionHint: "Text is enough on its own. Add a photo, voice note, or doodle if you like.",
    addPhoto: "Photo",
    addVoiceNote: "Voice note",
    addDoodle: "Doodle",
    photoLabel: "Photo",
    photoLetterCaption: "A moment for you",
    photoConfirmTitle: "Attach this photo?",
    photoConfirmHint: "Only the tree owner can view it once your wish opens.",
    photoAttach: "Attach photo",
    photoChooseAnother: "Choose another",
    photoCancel: "Cancel",
    photoCompressing: "Compressing photo to fit under {max}…",
    photoCompressedNote: "Compressed from {from} to {to}",
    photoCompressFailed: "Couldn’t compress that photo under {max}. Try a smaller image.",
    voiceNoteLabel: "Voice note",
    voiceNoteLetterCaption: "A note in my voice",
    doodleLabel: "Doodle",
    doodleLetterCaption: "A little sketch for you",
    removeAttachment: "Remove {kind}",
    sealedIncludes: "Includes {kinds}",
    attachmentsHeading: "Keepsakes attached",
    attachmentsUnavailable: "This keepsake couldn’t be loaded right now.",
    attachmentsLoading: "Unwrapping keepsake…",
    openPreview: "View larger",
    closePreview: "Close preview",
    uploadingStatus: "Preparing keepsakes…",
    textStillWorksHint: "You can remove an attachment and still hang your written wish.",
    svgRejected: "SVG and vector files aren’t supported. Choose a PNG, JPEG, or WebP image.",
    unsupportedType: "That file format isn’t supported. Allowed: {types}.",
    fileTooLarge: "That file is too large (max {max}).",
    tooManyAttachments: "You can add up to {max} keepsakes to one wish.",
    durationTooLong: "Voice notes must be {max} or shorter.",
    doodleTitle: "Draw a doodle",
    doodleHint: "Draw with touch, mouse, or arrow keys + Space.",
    doodleColorLabel: "Brush color",
    doodleSizeLabel: "Brush size",
    doodleUndo: "Undo",
    doodleClear: "Clear",
    doodleSave: "Attach doodle",
    doodleCancel: "Cancel",
    doodleEmpty: "Draw a stroke before attaching your doodle.",
    voiceTitle: "Record a voice note",
    voiceHint: "Remember: your voice may reveal who you are even if you send anonymously.",
    voiceTextAlternative: "No microphone? Your written wish works just as well.",
    voiceStart: "Start recording",
    voiceStop: "Stop recording",
    voiceReRecord: "Re-record",
    voiceSave: "Attach voice note",
    voiceCancel: "Cancel",
    voiceUnsupported: "Voice recording isn’t available on this device. Your written wish works on its own.",
    voicePermissionDenied: "Microphone access was blocked. Allow it or skip and send your written wish.",
    voiceRecordingLabel: "Recording",
    voiceNoAutoplay: "Voice notes never auto-play.",
    previewLabel: "Attached keepsakes",
  },
  exchange: {
    createTitle: "Create a Secret Santa",
    nameLabel: "Exchange name",
    budgetLabel: "Gift budget",
    currencyLabel: "Currency",
    timeZoneLabel: "Timezone",
    joinUntilLabel: "Join deadline",
    revealAtLabel: "Giver reveal date",
    createAction: "Create exchange",
    previewTitle: "You’re invited to {name}",
    joinDisplayNameLabel: "Name for this exchange",
    joinAction: "Join exchange",
    signInToJoin: "Sign in to join",
    joinClosed: "This exchange is no longer accepting new members.",
    rosterHeading: "Members",
    wishlistHeading: "Your wishlist",
    ideasLabel: "Gift ideas",
    dislikesLabel: "Dislikes or allergies",
    cityLabel: "City (optional)",
    saveWishlist: "Save wishlist",
    rulesHeading: "Exclusion pairs",
    addExclusion: "Add exclusion",
    saveRules: "Save exclusions",
    inviteHeading: "Exchange invite",
    drawAction: "Draw names",
    drawImpossible: "No valid pairing exists with the current exclusions and group size. Please adjust exclusions and try again.",
    assignmentHeading: "Your recipient",
    needsReviewBanner: "Someone left the group and your pairing was updated. Please review your recipient before locking.",
    lockAction: "Lock recipient before buying",
    lockedBadge: "Locked",
    purchaseAction: "Mark gift purchased",
    purchasedBadge: "Purchased",
    pausedBanner: "This exchange is paused because a locked gift prevented repair after someone left. Shopping is suspended.",
    leaveAction: "Leave exchange",
    leaveConfirm: "Leave this exchange? Your membership will end immediately.",
    endAction: "End exchange",
    endConfirm: "End this exchange for everyone? This cannot be undone.",
    revealHeading: "Who had you",
    revealPending: "Your Secret Santa will be revealed on {revealAt}.",
    giverLabel: "Your Secret Santa is {name}",
  },
  art: {
    treeSpruce: "Spruce Christmas tree",
    environmentTwilight: "Snowy forest clearing at twilight",
    topperStar: "Folded gold paper star",
    ornamentPenguin: "Penguin felt ornament",
    ornamentGingerbread: "Gingerbread ornament",
    ornamentMushroom: "Scarlet mushroom ornament",
    ornamentHeart: "Cranberry felt heart ornament",
    ornamentCocoa: "Cocoa mug ornament",
    ornamentBauble: "Frost-blue bauble ornament",
    ornamentFox: "Cinnamon fox ornament",
    ornamentSnowman: "Snowman ornament",
    giftCranberry: "Cranberry wrapped present",
    giftFrost: "Frost-blue wrapped present",
    giftPine: "Pine-green wrapped present",
    giftLilac: "Lilac wrapped present",
    giftKraft: "Kraft-paper wrapped present",
    giftCranberryOpen: "Opened cranberry present",
    ornamentMitten: "Knitted mitten ornament",
    ornamentSleepyMoon: "Sleepy moon ornament",
    ornamentCandyCane: "Candy cane ornament",
    ornamentBell: "Christmas bell ornament",
    moon: "Crescent moon",
    mailbox: "Snowy red mailbox",
    lantern: "Warm lantern",
    sleepingCat: "Sleeping tabby cat",
    awakeCat: "Curious tabby cat",
    fence: "Snow-covered fence",
    cardinal: "Red cardinal",
    holly: "Snow-covered holly",
  },
  errors: {
    INVALID_INPUT: "Please check your entries and try again.",
    DRAW_IMPOSSIBLE: "A valid draw isn’t possible with the current exclusions.",
    LIMIT_REACHED: "This limit has been reached for now.",
    SIGN_IN_REQUIRED: "Please sign in to continue.",
    NOT_ALLOWED: "You don’t have permission for this action.",
    RESOURCE_UNAVAILABLE: "This item or link is no longer available.",
    VERSION_CONFLICT: "Something changed in the meantime. We’ve refreshed—please review and try again.",
    ASSIGNMENT_CHANGED: "Your assignment changed after a group update. Please review your new recipient.",
    GROUP_PAUSED: "This exchange is currently paused.",
    KEY_REUSED: "That request key was already used with different details.",
    SEALED: "This wish is still sealed until Christmas.",
    RATE_LIMITED: "Too many requests right now. Please wait a moment.",
    TEMPORARILY_UNAVAILABLE: "Service is temporarily unavailable. Your draft is safe—please retry.",
  },
};

export function getMessages(locale: Locale = "en"): MessageCatalogue {
  switch (locale) {
    case "en":
    default:
      return EN_MESSAGES;
  }
}

export function formatMessage(
  template: string,
  vars: Record<string, string | number>
): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    key in vars ? String(vars[key]) : `{${key}}`
  );
}
