export type GradientHeroCardProps = {
    children: React.ReactNode;
    className?: string;
}

function GradientHeroCard({ children, className = '' }: GradientHeroCardProps) {
    return (
        <div
            className={`w-full p-6 flex text-center rounded-2xl bg-surface-card border border-border-subtle shadow-2xs ${className}`}
        >
            <div>
                {children}
            </div>
        </div>
    )
}

export default GradientHeroCard