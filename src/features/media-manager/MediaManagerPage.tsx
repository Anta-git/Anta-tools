import HowItWorks from '../../components/HowItWorks';
import ProjectLayout from '../../components/ProjectLayout';
import screenshot from './screenshot.webp';

const demo = '/media-manager/demo/';

export default function MediaManagerPage() {
  return (
    <ProjectLayout
      title="Media Manager"
      summary="Search a large picture collection on your own computer, and find the duplicates in it."
    >
      <a href={demo} className="block border border-line">
        <img src={screenshot} width={1600} height={1000} alt="The library page, with a search box, tags and a grid of photos" />
      </a>
      <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
        <a href={demo} className="button">Open the demo</a>
        <p className="text-muted">
          The app is written in Java, with a PostgreSQL database. The demo shows results saved from it, on 93 sample
          pictures.
        </p>
      </div>

      <HowItWorks>
        <p>
          A search like <code>(cat or dog) width&gt;=900</code> goes through a small parser that turns it into a tree,
          and the tree becomes one SQL query. What you type is only ever passed along as values, never as part of the
          SQL. If there’s a mistake in the search, the message says what was expected instead.
        </p>
        <p>
          Folders are scanned by background jobs, and the job queue is a table in the same database. Each batch of files
          is saved in one transaction with the job’s progress. If the app is killed halfway, the next start picks up
          from the last batch.
        </p>
        <p>
          The duplicate finder first picks likely pairs using a tiny version of every picture. Then it compares each
          pair closely and looks for the largest difference in any small patch, so a small edit is enough to tell two
          pictures apart. Saving a JPEG again also changes it, so the app works out how much of the difference that
          explains.
        </p>
        <p>
          This site has no Java server. A script ran the real app on the sample pictures and saved its answers for every
          tag and a few longer searches, and the demo reads those.
        </p>
      </HowItWorks>
    </ProjectLayout>
  );
}
