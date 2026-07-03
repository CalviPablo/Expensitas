import { Card } from "@/components/ui";

export function SuggestedQuestions({ questions }: { questions: string[] }) {
  if (!questions.length) return null;

  return (
    <section>
      <h2 className="mb-3 text-xl font-bold">Preguntas sugeridas para la administración</h2>
      <Card>
        <ul className="space-y-3">
          {questions.map((question, index) => (
            <li key={index} className="flex gap-2 text-sm leading-6">
              <span className="shrink-0 font-semibold text-moss">{index + 1}.</span>
              <span className="text-muted">{question}</span>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}
