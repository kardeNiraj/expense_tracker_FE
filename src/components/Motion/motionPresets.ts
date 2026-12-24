export const SPRING_SNAPPY = {
    type: 'spring' as const,
    stiffness: 420,
    damping: 32,
    mass: 0.8,
};

export const SPRING_SHEET = {
    type: 'spring' as const,
    stiffness: 370,
    damping: 34,
    mass: 0.88,
};

export const PAGE_TRANSITION = {
    duration: 0.18,
    ease: [0.22, 1, 0.36, 1] as const,
};
