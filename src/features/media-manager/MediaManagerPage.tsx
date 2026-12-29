import HowItWorks from '../../components/HowItWorks';
import ProjectLayout from '../../components/ProjectLayout';
import screenshot from './screenshot.webp';

const demo = '/media-manager/demo/';
const code = 'https://github.com/Anta-git/media-manager-tool';
const download = `${code}/releases/latest/download`;

export default function MediaManagerPage() {
  return (
    <ProjectLayout
      title="Media Manager"
      summary="Search a large picture collection on your own computer, and find the duplicates in it."
    >
      <a href={demo} className="block border border-line">
        <img src={screenshot} width={1600} height={1000} alt="The library page, with a search box, tags and a grid of photos" />
      </a>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <a href={`${download}/media-manager-windows.zip`} className="button button-primary">Download for Windows</a>
        <a href={`${download}/media-manager-linux.tar.gz`} className="button">Download for Linux</a>
        <a href={demo} className="button">Try the demo</a>
      </div>
      <div className="mt-5 max-w-[68ch] space-y-3 text-muted">
        <p>
          On Windows, unzip the download and open <code>media-manager.exe</code>. It opens in your browser, but your
          pictures never leave your computer. There’s nothing else to install. Windows may warn about an unknown
          publisher, because the app isn’t signed.
        </p>
        <p>
          The app is written in Java, with a PostgreSQL database. <a href={code} className="link">The code is on GitHub</a>,
          along with how to run it on Linux or a Mac.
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
          The demo is the app’s own page without the Java part behind it. A script ran the real app on the sample
          pictures and saved its answers for every tag and a few example searches, so those are the only ones it can show.
        </p>
      </HowItWorks>
    </ProjectLayout>
  );
}
